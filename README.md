# Sorta

*Keep what matters.* A local-first app for deciding which files to keep and which to remove, one card at a time.

- **Swipe mode:** one file, one decision (Keep / Remove / Skip / Undo).
- **Similar mode:** compare identical and near-identical files side by side.
- **Review:** nothing leaves your device until you confirm, and removal goes to the system Trash.
- **Folders and archives:** look inside a folder or ZIP before deciding; on the desktop a clean subfolder can be removed as a whole.

There is a desktop app (Linux first) and an Android app (11 or newer). iOS is not started.

## Desktop

Needs Node 22.13+ and pnpm 11.

```sh
pnpm install
pnpm dev          # start the app with hot reload
pnpm dist:linux   # build apps/desktop/release/Sorta-<version>-x86_64.AppImage
```

Keys: `←` Remove · `→` Keep · `Space` Skip · `Ctrl+Z` Undo · `Enter` Preview · `Esc` Close

## Android

Also needs JDK 17 and the Android SDK (`ANDROID_HOME`, or `sdk.dir` in `apps/mobile/android/local.properties`).

```sh
pnpm install
pnpm build:android   # apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

Swipe a card left to mark it Remove, right to Keep. Undo is at the top right, next to the options button that holds the other screens, the source, filters and settings.

Permissions, asked only when needed:

- **Photos, videos and audio**, to show the media library.
- **All files access**, only to move documents to the system Trash. Android offers no other way. Without it documents can be previewed and are left in place.

The app has no internet permission.
