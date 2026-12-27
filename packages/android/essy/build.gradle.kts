import com.vanniktech.maven.publish.AndroidSingleVariantLibrary
import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import org.jetbrains.kotlin.gradle.dsl.KotlinVersion

plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
    id("com.vanniktech.maven.publish")
}

// The same as Essy.VERSION: `checkVersion` compares them.
version = "0.1.0"
group = "io.github.arnabbagxd"

android {
    namespace = "io.github.arnabbagxd.essy"
    compileSdk = 36
    defaultConfig {
        minSdk = 21
        consumerProguardFiles("consumer-rules.pro")
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
    // Otherwise the test app targets minSdk, and new Android versions ask the user about an app that old.
    testOptions.targetSdk = 36
    lint {
        warningsAsErrors = true
        // Newer versions of the build tools and libraries aren't this library's problem, nor its users'.
        disable += setOf("GradleDependency", "AndroidGradlePluginVersion", "NewerVersionAvailable", "ObsoleteLintCustomCheck")
    }
}

kotlin {
    explicitApi()
    // What apps need at least: Kotlin 1.8.
    coreLibrariesVersion = "1.9.25"
    compilerOptions {
        jvmTarget = JvmTarget.JVM_1_8
        languageVersion = KotlinVersion.KOTLIN_1_9
        apiVersion = KotlinVersion.KOTLIN_1_9
    }
}

dependencies {
    implementation("com.android.installreferrer:installreferrer:2.2")
    // Only for apps that use it: see Navigation.kt.
    compileOnly("androidx.navigation:navigation-runtime:2.4.0")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test:core-ktx:1.6.1")
    androidTestImplementation("androidx.test.ext:junit-ktx:1.2.1")
}

val checkVersion by tasks.registering {
    val declared = version.toString()
    val source = file("src/main/kotlin/io/github/arnabbagxd/essy/Essy.kt")
    inputs.file(source)
    doLast { check("VERSION: String = \"$declared\"" in source.readText()) { "Essy.VERSION isn't $declared" } }
}
tasks.named("preBuild") { dependsOn(checkVersion) }

// The shared cases are read by the tests, so a change in them must run the tests again.
tasks.withType<Test>().configureEach {
    inputs.file(rootProject.file("../sdk-cases/cases.json")).withPathSensitivity(PathSensitivity.RELATIVE)
}

mavenPublishing {
    configure(AndroidSingleVariantLibrary(variant = "release", sourcesJar = true, publishJavadocJar = true))
    publishToMavenCentral(automaticRelease = false)
    // Maven Central needs signatures; a local build doesn't.
    if (providers.gradleProperty("signingInMemoryKey").isPresent) signAllPublications()
    coordinates("io.github.arnabbagxd", "essy-android", version.toString())
    pom {
        name = "Essy for Android"
        description = "Essy for Android apps: screens, goals, revenue attribution and web-to-app funnels."
        url = "https://github.com/arnabbagxd/essy/blob/main/docs/tracking/android.md"
        inceptionYear = "2026"
        licenses {
            license {
                name = "MIT License"
                url = "https://github.com/arnabbagxd/essy/blob/main/LICENSE"
            }
        }
        developers {
            developer {
                id = "arnabbagxd"
                name = "Essy contributors"
                url = "https://github.com/arnabbagxd"
            }
        }
        scm {
            url = "https://github.com/arnabbagxd/essy"
            connection = "scm:git:https://github.com/arnabbagxd/essy.git"
            developerConnection = "scm:git:ssh://git@github.com/arnabbagxd/essy.git"
        }
    }
}
