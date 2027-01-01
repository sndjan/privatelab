import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The signing key is not in the repository. -Psigning=<file> points to a
// properties file with storeFile, storePassword, keyAlias and keyPassword.
val signing = (findProperty("signing") as String?)?.let { path ->
    Properties().apply { file(path).inputStream().use { load(it) } }
}

android {
    namespace = "de.sndjan.lesstube"
    buildFeatures.buildConfig = true
    compileSdk = 36
    defaultConfig {
        // Also the address the page runs on: YouTube's player wants the app
        // id as its referrer.
        applicationId = "de.sndjan.lesstube"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
    }
    if (signing != null) {
        signingConfigs.create("own") {
            storeFile = file(signing.getProperty("storeFile"))
            storePassword = signing.getProperty("storePassword")
            keyAlias = signing.getProperty("keyAlias")
            keyPassword = signing.getProperty("keyPassword")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("own")
        }
    }
    // The built web app (npm run build in ../web).
    sourceSets["main"].assets.srcDir("../../web/dist")
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions.jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.webkit:webkit:1.14.0")
}

val checkWeb by tasks.registering {
    val index = file("../../web/dist/index.html")
    doLast { check(index.exists()) { "Run npm run build in lesstube/web first." } }
}
tasks.named("preBuild") { dependsOn(checkWeb) }
