import groovy.json.JsonSlurper
import java.net.URI
import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Jedna konfiguracja Spotify dla strony i apki, w głównym katalogu repozytorium.
val spotifyConfig = JsonSlurper().parseText(
    providers.fileContents(rootProject.layout.projectDirectory.file("../spotify.config.json")).asText.get()
) as Map<*, *>
val spotifyClientId = spotifyConfig["clientId"] as String
val spotifyRedirectUri = spotifyConfig["androidRedirectUri"] as String
require(spotifyClientId.isEmpty() || Regex("[0-9a-f]{32}").matches(spotifyClientId)) {
    "clientId w spotify.config.json powinien mieć 32 znaki (0-9, a-f). Skopiuj go jeszcze raz z panelu Spotify."
}

// Ten sam klucz podpisuje wersję testową i końcową, żeby SHA-1 wpisany w panelu Spotify się nie zmieniał.
val keystoreFile = rootProject.file("keystore.properties")
require(keystoreFile.exists()) {
    "Brakuje android/keystore.properties. Przywróć ten plik i android/keystore/rocznik.jks z kopii zapasowej."
}
val keystore = Properties().apply { keystoreFile.inputStream().use { load(it) } }

android {
    namespace = "app.hipster"
    compileSdk = 37

    defaultConfig {
        applicationId = "app.hipster"
        minSdk = 28
        targetSdk = 37
        versionCode = 1
        versionName = "0.1"

        buildConfigField("String", "SPOTIFY_CLIENT_ID", "\"$spotifyClientId\"")
        buildConfigField("String", "SPOTIFY_REDIRECT_URI", "\"$spotifyRedirectUri\"")
        URI(spotifyRedirectUri).let {
            manifestPlaceholders["redirectScheme"] = it.scheme
            manifestPlaceholders["redirectHost"] = it.host
        }
    }

    signingConfigs {
        create("hipster") {
            storeFile = rootProject.file(keystore.getProperty("storeFile"))
            storePassword = keystore.getProperty("storePassword")
            keyAlias = keystore.getProperty("keyAlias")
            keyPassword = keystore.getProperty("keyPassword")
        }
    }

    buildTypes {
        debug { signingConfig = signingConfigs.getByName("hipster") }
        release { signingConfig = signingConfigs.getByName("hipster") }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    // Spotify App Remote nie jest w Maven Central. Plik pochodzi z
    // https://github.com/spotify/android-sdk/releases/tag/v0.8.0-appremote_v2.1.0-auth
    implementation(files("libs/spotify-app-remote-release-0.8.0.aar"))
    implementation("com.google.code.gson:gson:2.15.0")
    implementation("com.spotify.android:auth:5.0.0")

    implementation(platform("androidx.compose:compose-bom:2026.09.00"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.13.1")
}
