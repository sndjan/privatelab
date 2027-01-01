package de.sndjan.lesstube

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.updatePadding
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.concurrent.Executors

/**
 * Shows the web app from the APK's assets and gives it what a page can't do
 * itself (see web/src/bridge.ts): files, requests to YouTube, sharing.
 *
 * The page runs on https://<app id>/, which makes the app id the referrer that
 * YouTube's embedded player asks apps for. The bridge is offered to that
 * address only, so the player's frame can't reach it.
 */
class MainActivity : ComponentActivity() {
    private val origin = "https://${BuildConfig.APPLICATION_ID}"
    private lateinit var root: FrameLayout
    private lateinit var web: WebView
    private val network = Executors.newFixedThreadPool(6)
    private val disk = Executors.newSingleThreadExecutor()

    private var page: JavaScriptReplyProxy? = null
    private var waiting: JSONObject? = null
    private var fullscreen: View? = null
    private var immersive = false
    private var chosen: ValueCallback<Array<Uri>>? = null
    private var export: Pair<String, (Boolean) -> Unit>? = null

    private val chooseFiles = registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        chosen?.onReceiveValue(uris.toTypedArray())
        chosen = null
    }
    private val createFile = registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        val (text, done) = export ?: return@registerForActivityResult
        export = null
        if (uri == null) return@registerForActivityResult done(false)
        disk.execute {
            val ok = runCatching {
                contentResolver.openOutputStream(uri, "wt")!!.use { it.write(text.toByteArray()) }
            }.isSuccess
            runOnUiThread { done(ok) }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        root = FrameLayout(this)
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            // While a video fills the screen it may go under the camera hole.
            val types = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime() or
                (if (immersive) 0 else WindowInsetsCompat.Type.displayCutout())
            val edge = insets.getInsets(types)
            if (fullscreen == null) root.updatePadding(edge.left, edge.top, edge.right, edge.bottom)
            else root.updatePadding(0, 0, 0, 0)
            insets
        }
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            root.addView(TextView(this).apply {
                setText(R.string.old_webview)
                textSize = 18f
                setPadding(64, 160, 64, 64)
            })
            return
        }
        openPage()
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    fullscreen != null -> leaveFullscreen()
                    page != null -> tell(JSONObject().put("event", "back"))
                    else -> moveTaskToBack(true)
                }
            }
        })
        if (savedInstanceState == null) take(intent)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun openPage() {
        web = WebView(this)
        web.setBackgroundColor(getColor(R.color.background))
        web.overScrollMode = View.OVER_SCROLL_NEVER
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            // The layout is made for phones; the system's font size still counts.
            setSupportZoom(false)
        }
        // YouTube's player keeps its consent and "not a bot" state in cookies.
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true)
        WebViewCompat.addWebMessageListener(web, "LessTubeNative", setOf(origin)) { _, message, _, isMainFrame, reply ->
            if (isMainFrame) message.data?.let { answer(JSONObject(it), reply) }
        }
        val assets = WebViewAssetLoader.Builder()
            .setDomain(BuildConfig.APPLICATION_ID)
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                assets.shouldInterceptRequest(request.url)

            // The page itself never goes anywhere else.
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                request.isForMainFrame && request.url.host != BuildConfig.APPLICATION_ID

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                page = null
                leaveFullscreen()
                root.removeView(view)
                view.destroy()
                openPage()
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                if (fullscreen != null) return callback.onCustomViewHidden()
                fullscreen = view
                hidden = callback
                view.setBackgroundColor(Color.BLACK)
                root.addView(view, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
                requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                showBars()
            }

            override fun onHideCustomView() = leaveFullscreen()

            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                chosen?.onReceiveValue(null)
                chosen = callback
                return try {
                    chooseFiles.launch(arrayOf("*/*"))
                    true
                } catch (_: ActivityNotFoundException) {
                    chosen = null
                    false
                }
            }
        }
        root.addView(web, 0, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        web.loadUrl("$origin/index.html")
    }

    private var hidden: WebChromeClient.CustomViewCallback? = null

    private fun leaveFullscreen() {
        val view = fullscreen ?: return
        fullscreen = null
        root.removeView(view)
        hidden?.onCustomViewHidden()
        hidden = null
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        showBars()
    }

    private fun showBars() {
        val bars = WindowCompat.getInsetsController(window, root)
        bars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        if (fullscreen != null || immersive) bars.hide(WindowInsetsCompat.Type.systemBars())
        else bars.show(WindowInsetsCompat.Type.systemBars())
        ViewCompat.requestApplyInsets(root)
    }

    /** What was shared to LessTube, or a YouTube link opened with it. */
    private fun take(intent: Intent?) {
        val text = when (intent?.action) {
            Intent.ACTION_SEND -> intent.getStringExtra(Intent.EXTRA_TEXT)
            Intent.ACTION_VIEW -> intent.dataString
            else -> null
        } ?: return
        val event = JSONObject().put("event", "text").put("text", text).put("play", intent?.action == Intent.ACTION_VIEW)
        if (page == null) waiting = event else tell(event)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        take(intent)
    }

    private fun tell(message: JSONObject) {
        page?.postMessage(message.toString())
    }

    private fun answer(ask: JSONObject, reply: JavaScriptReplyProxy) {
        fun done(ok: Boolean, body: String? = null, status: Int? = null) {
            val message = JSONObject().put("id", ask.getInt("id")).put("ok", ok).put("body", body).put("status", status)
            runOnUiThread { runCatching { reply.postMessage(message.toString()) } }
        }
        when (ask.getString("op")) {
            "ready" -> {
                page = reply
                waiting?.let(::tell)
                waiting = null
                done(true)
            }
            "load" -> disk.execute {
                runCatching { Store.read(filesDir, ask.getString("name")) }
                    .fold({ done(true, it) }, { done(false, it.message) })
            }
            "save" -> disk.execute {
                runCatching { Store.write(filesDir, ask.getString("name"), ask.getString("text")) }
                    .fold({ done(true) }, { done(false, it.message) })
            }
            "fetch" -> network.execute {
                try {
                    val (status, body) = YouTube.get(ask.getString("url"), ask.optString("key"))
                    done(true, body, status)
                } catch (e: IOException) {
                    done(false, e.message)
                }
            }
            "share" -> {
                val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, ask.getString("text"))
                startActivity(Intent.createChooser(send, null))
                done(true)
            }
            "open" -> done(openOutside(Uri.parse(ask.getString("url"))))
            "export" -> {
                export = ask.getString("text") to { ok -> done(ok) }
                runCatching { createFile.launch(ask.getString("name")) }.onFailure { done(false, it.message) }
            }
            "immersive" -> {
                immersive = ask.getBoolean("on")
                showBars()
                done(true)
            }
            "exit" -> {
                moveTaskToBack(true)
                done(true)
            }
            else -> done(false, "?")
        }
    }

    /** Opens a link in another app: never in LessTube itself, which takes YouTube links too. */
    private fun openOutside(uri: Uri): Boolean {
        if (uri.scheme != "https") return false
        val view = Intent(Intent.ACTION_VIEW, uri)
        if (uri.host == "www.youtube.com") {
            try {
                startActivity(Intent(view).setPackage("com.google.android.youtube"))
                return true
            } catch (_: ActivityNotFoundException) {
                // Not installed: the browser.
            }
        }
        val browser = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_BROWSER).setData(uri)
        return listOf(browser, view).any { runCatching { startActivity(it) }.isSuccess }
    }

    override fun onPause() {
        super.onPause()
        if (::web.isInitialized) web.onPause()
    }

    override fun onResume() {
        super.onResume()
        if (::web.isInitialized) web.onResume()
    }

    override fun onDestroy() {
        if (::web.isInitialized) web.destroy()
        network.shutdown()
        disk.shutdown()
        super.onDestroy()
    }
}

/** The app's data: one JSON file each in files/data. */
object Store {
    private fun file(dir: File, name: String): File {
        require(name in setOf("library", "videos", "history"))
        return File(File(dir, "data").apply { mkdirs() }, "$name.json")
    }

    fun read(dir: File, name: String): String = file(dir, name).let { if (it.exists()) it.readText() else "" }

    /** Written beside the old file first, so a crash never leaves half a file. */
    fun write(dir: File, name: String, text: String) {
        val target = file(dir, name)
        val fresh = File(target.path + ".new")
        fresh.outputStream().use {
            it.write(text.toByteArray())
            it.fd.sync()
        }
        if (!fresh.renameTo(target)) throw IOException("rename")
    }
}
