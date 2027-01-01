package de.sndjan.lesstube

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Reads from YouTube and its Data API, and from nowhere else. */
object YouTube {
    private const val LIMIT = 6_000_000

    // Asks for the desktop pages: the mobile ones don't name the channel's id.
    private const val DESKTOP = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"

    fun get(address: String, key: String): Pair<Int, String> {
        val url = URL(address)
        if (url.protocol != "https" || url.host !in setOf("www.youtube.com", "www.googleapis.com")) throw IOException("host")
        val connection = url.openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 15_000
            connection.readTimeout = 20_000
            connection.setRequestProperty("Accept-Language", "de,en;q=0.8")
            if (url.host == "www.googleapis.com") {
                if (key.isNotEmpty()) connection.setRequestProperty("X-Goog-Api-Key", key)
            } else {
                // Marks YouTube's cookie question as answered; in Europe it
                // would otherwise come instead of a channel's page.
                connection.setRequestProperty("Cookie", "SOCS=CAI")
                connection.setRequestProperty("User-Agent", DESKTOP)
            }
            val status = connection.responseCode
            val stream = (if (status < 400) connection.inputStream else connection.errorStream) ?: return status to ""
            val text = stream.bufferedReader().use { reader ->
                val out = StringBuilder()
                val buffer = CharArray(16_384)
                while (out.length < LIMIT) {
                    val n = reader.read(buffer)
                    if (n < 0) break
                    out.appendRange(buffer, 0, n)
                }
                out.toString()
            }
            return status to text
        } finally {
            connection.disconnect()
        }
    }
}
