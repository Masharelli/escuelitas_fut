import java.util.Properties

plugins {
    id("com.android.application")
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

val releaseProperties = Properties()
val releasePropertiesFile = System.getenv("MOBILE_SIGNING_PROPERTIES")
    ?.let { file(it) } ?: rootProject.file("key.properties")
if (releasePropertiesFile.isFile) {
    releasePropertiesFile.inputStream().use { releaseProperties.load(it) }
}

val checkReleaseSigning by tasks.registering {
    doLast {
        check(releasePropertiesFile.isFile) {
            "Configura android/key.properties o MOBILE_SIGNING_PROPERTIES para firmar Android release."
        }
    }
}
tasks.matching { it.name == "packageRelease" || it.name == "packageReleaseBundle" }.configureEach {
    dependsOn(checkReleaseSigning)
}

android {
    namespace = "mx.escuelitasfut.escuelitas_fut"
    compileSdk = maxOf(flutter.compileSdkVersion, 36)
    ndkVersion = "27.0.12077973"

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_11.toString()
    }

    defaultConfig {
        applicationId = "mx.escuelitasfut.escuelitas_fut"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = maxOf(flutter.targetSdkVersion, 36)
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        create("release") {
            if (releasePropertiesFile.isFile) {
                fun property(name: String): String = requireNotNull(releaseProperties.getProperty(name)) {
                    "Falta $name en las propiedades de firma de Android."
                }
                storeFile = releasePropertiesFile.parentFile.resolve(property("storeFile"))
                storePassword = property("storePassword")
                keyAlias = property("keyAlias")
                keyPassword = property("keyPassword")
            }
        }
    }
    buildTypes {
        release { signingConfig = signingConfigs.getByName("release") }
    }
}

flutter {
    source = "../.."
}
