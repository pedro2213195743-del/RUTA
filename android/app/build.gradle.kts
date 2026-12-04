import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

val rutaProps = Properties()
val rutaPropsFile = rootProject.file("ruta.properties")
if (rutaPropsFile.exists()) rutaPropsFile.inputStream().use { rutaProps.load(it) }
val rutaWebUrl = rutaProps.getProperty("RUTA_WEB_URL", "https://CAMBIA-ESTE-DOMINIO.invalid")
val rutaApiBase = rutaProps.getProperty("RUTA_API_BASE", "https://CAMBIA-ESTE-API.invalid/api")

val keystorePath = System.getenv("RUTA_KEYSTORE_FILE") ?: rutaProps.getProperty("RUTA_KEYSTORE_FILE", "")
val keystorePassword = System.getenv("RUTA_KEYSTORE_PASSWORD") ?: rutaProps.getProperty("RUTA_KEYSTORE_PASSWORD", "")
val releaseKeyAlias = System.getenv("RUTA_KEY_ALIAS") ?: rutaProps.getProperty("RUTA_KEY_ALIAS", "")
val releaseKeyPass = System.getenv("RUTA_KEY_PASSWORD") ?: rutaProps.getProperty("RUTA_KEY_PASSWORD", "")
val hasReleaseKeystore = keystorePath.isNotBlank() && file(keystorePath).exists()

android {
    namespace = "mx.ruta.movilidad"
    compileSdk = 35
    defaultConfig {
        applicationId = "mx.ruta.movilidad"
        minSdk = 26
        targetSdk = 35
           versionCode = 16
        versionName = "34.3.0"
        buildConfigField("String", "RUTA_WEB_URL", "\"$rutaWebUrl\"")
        buildConfigField("String", "RUTA_API_BASE", "\"$rutaApiBase\"")
    }
    signingConfigs {
        if (hasReleaseKeystore) {
            create("release") {
                storeFile = file(keystorePath)
                storePassword = keystorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPass
            }
        }
    }
    buildTypes {
        getByName("release") {
            isMinifyEnabled = false
            isShrinkResources = false
            signingConfig = if (hasReleaseKeystore) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-messaging-ktx")
}
