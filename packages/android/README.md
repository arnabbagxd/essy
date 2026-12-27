# Essy Data for Android

[Essy](https://github.com/arnabbagxd/essy) for Android apps: screens, goals and users on the same dashboard as
your website, and web-to-app funnels with the revenue they bring, also through an install from Google Play. Kotlin or
Java, Android 5.0 (API 21) and later.

> **Beta.** Tested on Android emulators against the Essy server, not yet in a published app.

```kotlin
import io.github.arnabbagxd.essy.Essy
import io.github.arnabbagxd.essy.trackScreens

Essy.start(this, "https://analytics.example.com", "your-website-id")  // in Application.onCreate

navController.trackScreens()  // or Essy.screen("Settings")
Essy.track("subscribed", mapOf("plan" to "pro"))
Essy.identify(userId = "usr_123", email = "jane@example.com")
```

Guide: [docs/tracking/android.md](../../docs/tracking/android.md).

## Working on it

With a JDK 17 or later and the Android SDK:

```bash
cd packages/android
./gradlew :essy:testReleaseUnitTest :essy:lintRelease    # no device needed

# On a device or emulator, against a real Essy
(cd ../.. && npm run build && node scripts/sdk-e2e.mjs)        # in another terminal
./gradlew :essy:connectedDebugAndroidTest -Pandroid.testInstrumentationRunnerArguments.essyUrl=http://10.0.2.2:3999
./gradlew :sample:assembleRelease && sample/run-demo.sh /tmp/shots
```

- `Client.kt` does the work and knows nothing about Android. The Swift SDK's `Client.swift` is the same, step by step,
  and both run the [shared cases](../sdk-cases): change them together.
- [`sample`](sample) is a Compose app with Jetpack Navigation. Its release build is shrunk by R8, like a published app.

## Not published yet

The library isn't on Maven Central. The [guide](../../docs/tracking/android.md#install) says how to build it yourself.
