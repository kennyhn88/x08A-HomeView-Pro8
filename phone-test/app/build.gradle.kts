plugins { id("com.android.application") }
val museGadgetSdkVersion = "v0.1.0"
android {
    namespace = "jp.nuits.echomuse"
    compileSdk = 35
    defaultConfig {
        applicationId = "io.github.kenny.homeview"
        minSdk = 29
        targetSdk = 34
        versionCode = 286
        versionName = "0.1.6-phone286"
        buildConfigField("String", "MUSE_GADGET_SDK_VERSION", "\"$museGadgetSdkVersion\"")
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
    }
    buildFeatures { buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    signingConfigs {
        create("hvdebug") {
            storeFile = file("../../dist/hv-debug.jks")
            storePassword = System.getenv("HV_KS_PASS") ?: "android"
            keyAlias = System.getenv("HV_KS_ALIAS") ?: "androiddebugkey"
            keyPassword = System.getenv("HV_KS_PASS") ?: "android"
        }
    }
    buildTypes {
        debug { signingConfig = signingConfigs.getByName("hvdebug") }
        release { isMinifyEnabled = false; signingConfig = signingConfigs.getByName("hvdebug") }
    }
    sourceSets {
        getByName("main") {
            java.srcDirs("src/main/java", "../../android-launcher/src")
            res.srcDirs("src/main/res", "../../android-launcher/res")
            assets.srcDirs("src/main/assets")
            jniLibs.srcDirs("../../android-launcher/lib")
            manifest.srcFile("src/main/AndroidManifest.xml")
        }
    }
    packaging { resources.excludes += setOf("META-INF/DEPENDENCIES", "META-INF/LICENSE*", "META-INF/NOTICE*") }
    lint { checkReleaseBuilds = false; abortOnError = false }
}
dependencies {
    implementation("com.google.zxing:core:3.5.3")
    implementation("org.bouncycastle:bcprov-jdk18on:1.87")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.11.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")
    implementation("com.github.nuitsjp.muse-gadget-android:media-rtc:$museGadgetSdkVersion")
    implementation("com.github.nuitsjp.muse-gadget-android:wakeword:$museGadgetSdkVersion")
}
