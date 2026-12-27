# essy-react-native

[Essy](https://github.com/arnabbagxd/essy) for React Native and Expo: screens, goals and users on the same
dashboard as your website, and web-to-app funnels where a visitor who goes from the website to the app stays the same
visitor, with the revenue they bring.

> **Beta.** Tested in release builds on an iOS simulator and an Android emulator, not yet in a published app. Please [open an issue](https://github.com/arnabbagxd/essy/issues) if it behaves
> differently in yours.

The SDK isn't on npm yet. Copy the folder `packages/react-native` into your app's project, for example as
`essy-react-native`, and install it from there:

```bash
npx expo install ./essy-react-native @react-native-async-storage/async-storage react-native-get-random-values
```

Without Expo, use `npm install` and then `npx pod-install`. React Native before 0.81 needs older versions of the other
two: `@react-native-async-storage/async-storage@2 react-native-get-random-values@1`.

```tsx
import { createNavigationContainerRef, NavigationContainer } from "@react-navigation/native";
import Essy from "essy-react-native";

Essy.init({ host: "https://analytics.example.com", websiteId: "your-website-id", appId: "com.example.app" });

// React Navigation
const navigationRef = createNavigationContainerRef();
<NavigationContainer ref={navigationRef} {...Essy.navigation(navigationRef)}>

Essy.track("subscribed", { plan: "pro" });
Essy.identify({ user_id: "usr_123", email: "jane@example.com" });
```

Add the app id in Essy first: **Settings → Websites → Mobile apps**.

Links from your website into the app can carry the visitor (`_or_vid`), and the SDK reads them from the link that
opens the app, or from the Google Play install referrer.

It also reports each install once, with
[which ad or link led to it](https://github.com/arnabbagxd/essy/blob/main/docs/tracking/app-installs.md) as far as
Google Play or Apple says. That needs its native part, so build the app again after an update from an earlier version. In Expo Go, everything else works.

Guide:
[docs/tracking/mobile-apps.md](https://github.com/arnabbagxd/essy/blob/main/docs/tracking/mobile-apps.md).

What changed in each version: [CHANGELOG.md](https://github.com/arnabbagxd/essy/blob/main/packages/react-native/CHANGELOG.md).

MIT license.
