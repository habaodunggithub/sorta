plugins {
    id("com.android.application")
}

// The version is set once, in apps/mobile/package.json. Minor and patch stay below 100.
val appVersion = Regex(""""version":\s*"(\d+)\.(\d+)\.(\d+)"""")
    .find(file("../../package.json").readText())!!
    .destructured.toList().map(String::toInt)

// Releases are signed by CI with the owner's key; without it the release APK is unsigned.
val keystore = providers.environmentVariable("SORTA_KEYSTORE").orNull

android {
    namespace = "app.sorta.mobile"
    compileSdk = 37

    defaultConfig {
        applicationId = "app.sorta.mobile"
        // The system Trash (MediaStore.createTrashRequest) starts with Android 11.
        minSdk = 30
        targetSdk = 36
        versionCode = appVersion[0] * 10000 + appVersion[1] * 100 + appVersion[2]
        versionName = appVersion.joinToString(".")
    }

    signingConfigs {
        if (keystore != null) {
            create("release") {
                storeFile = file(keystore)
                storeType = "pkcs12"
                storePassword = providers.environmentVariable("SORTA_KEYSTORE_PASSWORD").get()
                keyAlias = "sorta"
                keyPassword = storePassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (keystore != null) signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    // The interface, built by Vite into apps/mobile/dist/web.
    sourceSets["main"].assets.directories.add("../../dist")
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation("androidx.activity:activity:1.13.0")
    implementation("androidx.core:core:1.19.1")
    implementation("androidx.webkit:webkit:1.18.0")
}
