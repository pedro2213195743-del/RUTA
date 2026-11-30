import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Aplica Google Services automáticamente cuando exista google-services.json local o en CI secreto;
// permite compilar y verificar el APK de depuración sin credenciales comprometidas en Git.
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

val rutaProps = Properties()
val rutaPropsFile = rootProject.file("ruta.properties")
if (rutaPropsFile.exists()) rutaPropsFile.inputStream().use { rutaProps.load(it) }
val rutaWebUrl = rutaProps.getProperty("RUTA_WEB_URL", "https://CAMBIA-ESTE-DOMINIO.invalid")
val rutaApiBase = rutaProps.getProperty("RUTA_API_BASE", "https://CAMBIA-ESTE-API.invalid/api")

android {
    namespace = "mx.ruta.movilidad"
    compileSdk = 35
    defaultConfig {
        applicationId = "mx.ruta.movilidad"
        minSdk = 26
        targetSdk = 35
        versionCode = 2
        versionName = "26.0.0"
        buildConfigField("String", "RUTA_WEB_URL", "\"$rutaWebUrl\"")
        buildConfigField("String", "RUTA_API_BASE", "\"$rutaApiBase\"")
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
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-messaging-ktx")
}
