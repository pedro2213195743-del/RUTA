import org.gradle.api.GradleException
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
if (rutaPropsFile.exists()) {
    rutaPropsFile.inputStream().use { rutaProps.load(it) }
}

fun resolveConfig(key: String, fallback: String = ""): String {
    val fromEnv = System.getenv(key)?.trim().orEmpty()
    if (fromEnv.isNotEmpty()) return fromEnv
    val fromProps = rutaProps.getProperty(key, "").trim()
    if (fromProps.isNotEmpty()) return fromProps
    return fallback
}

val rutaWebUrl = resolveConfig("RUTA_WEB_URL", "https://CAMBIA-ESTE-DOMINIO.invalid")
val rutaApiBase = resolveConfig("RUTA_API_BASE", "https://CAMBIA-ESTE-API.invalid/api")

val keystorePath = resolveConfig("RUTA_KEYSTORE_FILE")
val keystorePassword = resolveConfig("RUTA_KEYSTORE_PASSWORD")
val releaseKeyAlias = resolveConfig("RUTA_KEY_ALIAS")
val releaseKeyPass = resolveConfig("RUTA_KEY_PASSWORD")

val hasReleaseKeystore =
    keystorePath.isNotBlank() &&
        file(keystorePath).exists() &&
        keystorePassword.isNotBlank() &&
        releaseKeyAlias.isNotBlank() &&
        releaseKeyPass.isNotBlank()

val isReleaseTaskRequested = gradle.startParameter.taskNames.any { taskName ->
    taskName.contains("Release", ignoreCase = true) &&
        !taskName.contains("lint", ignoreCase = true)
}

if (isReleaseTaskRequested && !hasReleaseKeystore) {
    throw GradleException(
        "Compilación Release bloqueada por seguridad: faltan las credenciales de firma permanente " +
            "(RUTA_KEYSTORE_FILE, RUTA_KEYSTORE_PASSWORD, RUTA_KEY_ALIAS, RUTA_KEY_PASSWORD). " +
            "Jamás se permite firmar un APK oficial de producción con la llave debug ni con llaves efímeras."
    )
}

android {
    namespace = "mx.ruta.movilidad"
    compileSdk = 35

    defaultConfig {
        applicationId = "mx.ruta.movilidad"
        minSdk = 26
        targetSdk = 35
        versionCode = 29
        versionName = "35.0.0"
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
                enableV1Signing = true
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }

    buildTypes {
        getByName("debug") {
            isMinifyEnabled = false
        }
        getByName("release") {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            if (hasReleaseKeystore) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-messaging-ktx")
}
