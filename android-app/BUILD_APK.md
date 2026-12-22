# Build CubeRush Android APK

This folder contains the complete, ready-to-build Android project (`com.cuberush.app`) wrapping the standalone `html-css-js/` web app inside a hardware-accelerated WebGL `WebView` with:
- Native Android 12+ SplashScreen API + smooth animated CubeRush intro splash
- Rounded launcher icons at all screen densities (`mdpi` → `xxxhdpi`)
- `WebViewAssetLoader` serving over `https://appassets.androidplatform.net/` so ES modules, the Kociemba solver Web Worker, WebGL, and `localStorage` work reliably offline
- Back button navigation + double-tap-to-exit toast

## Option 1 — Automatic Cloud APK (No Android Studio needed!)
1. Push this repository to GitHub.
2. Open the **Actions** tab → run **Build CubeRush Android APK** (it also runs automatically on push).
3. Download **`CubeRush-debug.apk`** from the workflow Artifacts and install it on any Android phone!

## Option 2 — Build locally in Android Studio
1. Open the `android-app/` folder in **Android Studio**.
2. Wait for Gradle Sync to finish.
3. Click **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. Your APK will be saved at:
   `android-app/app/build/outputs/apk/debug/app-debug.apk`

## Note for Google Sign-In inside the APK
If you use Google Sign-In inside the WebView/APK, add `appassets.androidplatform.net` under Firebase Console → **Authentication → Settings → Authorized domains** (project `gen-lang-client-0512543173`).

## Updating Web Files in the APK
Whenever you rebuild `html-css-js/`, copy its contents into:
`android-app/app/src/main/assets/www/`
