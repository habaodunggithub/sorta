plugins {
    id("com.android.application")
}

android {
    namespace = "app.sorta.mobile"
    compileSdk = 37

    defaultConfig {
        applicationId = "app.sorta.mobile"
        // The system Trash (MediaStore.createTrashRequest) starts with Android 11.
        minSdk = 30
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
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
