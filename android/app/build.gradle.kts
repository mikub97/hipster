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
        versionCode = 4
        versionName = "1.2"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        // Procesory prawdziwych telefonów. Bez wersji na emulator APK jest o połowę mniejszy.
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }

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
        release {
            signingConfig = signingConfigs.getByName("hipster")
            // Wycina kod bibliotek, którego apka nie używa. Bez tego APK ma 44 MB zamiast 7,5 MB.
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // Próby z androidTest korzystają z klas, których apka nie potrzebuje. Budować je z -Pproba -PtestBuildType=release.
            if (providers.gradleProperty("proba").isPresent) proguardFile("proguard-proba.pro")
        }
    }

    // Domyślnie próby idą na wersji testowej, a z -PtestBuildType=release na odchudzonej, takiej jak u graczy.
    testBuildType = providers.gradleProperty("testBuildType").getOrElse("debug")

    // Apkę pobiera się z GitHuba, więc liczy się rozmiar pliku. Telefon rozpakowuje te części przy instalacji.
    packaging {
        dex.useLegacyPackaging = true
        jniLibs.useLegacyPackaging = true
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }
}

// Plansza „Gry w podróży” powstaje z kodu w web/ i nie ma jej w repozytorium.
val checkTable = tasks.register("checkTable") {
    val table = layout.projectDirectory.file("src/main/assets/table/index.html").asFile
    doLast { require(table.exists()) { "Brakuje planszy do gry w podróży. Uruchom najpierw „npm ci” i „npm run table” w folderze web." } }
}
tasks.named("preBuild") { dependsOn(checkTable) }

dependencies {
    // Spotify App Remote nie jest w Maven Central. Plik pochodzi z
    // https://github.com/spotify/android-sdk/releases/tag/v0.8.0-appremote_v2.1.0-auth
    implementation(files("libs/spotify-app-remote-release-0.8.0.aar"))
    implementation("com.google.code.gson:gson:2.15.0")
    implementation("com.spotify.android:auth:5.0.0")

    implementation(platform("androidx.compose:compose-bom:2026.09.00"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.13.1")

    implementation("androidx.camera:camera-camera2:1.7.0")
    implementation("androidx.camera:camera-view:1.7.0")
    implementation("androidx.camera:camera-mlkit-vision:1.7.0")
    // Wersja z modelem w środku apki, więc czyta kody bez internetu.
    implementation("com.google.mlkit:barcode-scanning:17.3.0")

    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test:runner:1.7.0")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
}
