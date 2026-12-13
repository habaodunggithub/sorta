# Sorta

_Keep what matters._ Sorta helps you clear out photos, videos and files: you see one file at a time and decide whether to keep it or remove it.

- **Swipe:** one file, one decision: Keep, Remove, Skip or Undo.
- **Similar:** finds identical and near-identical files and shows them side by side.
- **Review:** shows everything you marked for removal. Nothing is removed until you confirm it here, and even then it goes to the Trash or Recycle Bin, where you can still get it back.
- **Folders and archives:** look inside a folder or a ZIP file before you decide. On the desktop, a subfolder can be removed in one go.

Sorta works on your own device. It needs no account and no internet connection, and it never sends your files anywhere.

| Platform | Needs                             | Download                      |
| -------- | --------------------------------- | ----------------------------- |
| Windows  | Windows 10 or 11, 64-bit          | `Sorta-Setup-<version>-x64.exe` |
| Linux    | A 64-bit (x86_64) distribution    | `Sorta-<version>-x86_64.AppImage` |
| Android  | Android 11 or newer               | `Sorta-<version>-android.apk`  |

iOS and macOS are not available.

## Install

Download the file for your device from the [latest release](https://github.com/habaodunggithub/sorta/releases/latest), under **Assets**.

### Windows

1. Run `Sorta-Setup-<version>-x64.exe`.
2. The installer is not signed yet, so Windows SmartScreen may warn about it. Choose **More info**, then **Run anyway**.
3. Follow the installer. It installs Sorta for your user account only and does not need administrator rights. Sorta then appears in the Start menu.

To update, run the installer of the newer version. To uninstall, go to **Settings → Apps → Installed apps → Sorta → Uninstall**.

### Linux

An AppImage runs without being installed:

```sh
chmod +x Sorta-<version>-x86_64.AppImage
./Sorta-<version>-x86_64.AppImage
```

If it does not start on Ubuntu 22.04 or newer, install FUSE 2 first (`sudo apt install libfuse2`, or `libfuse2t64` on Ubuntu 24.04).

To update, download the new AppImage and delete the old one.

### Android

1. Open `Sorta-<version>-android.apk` on your phone.
2. Allow your browser or file manager to install unknown apps when Android asks.
3. Choose **Install**. If Google Play Protect warns about an unknown app, choose to install it anyway.

To update, install the newer APK the same way; your decisions in the app are kept.

## Use it

1. Add a folder: **Choose folder** on the first screen, or **Add folder** later. On Android you can also pick your whole photo library or one album.
2. Decide file by file. Remove only marks a file; nothing on disk changes yet.
3. Open **Review**, check the list and confirm. The marked files go to the Trash, or the Recycle Bin on Windows.

Keyboard shortcuts on the desktop:

| Key              | Action           |
| ---------------- | ---------------- |
| `←`              | Remove           |
| `→`              | Keep             |
| `Space`          | Skip             |
| `Ctrl+Z`         | Undo             |
| `Enter`          | Open the preview |
| `Esc`            | Close            |

On a phone, swipe the card left to remove it or right to keep it. Undo is at the top right, next to the **⋮** button that holds the other screens, the source, the filters and the settings.

## Safety

Sorta only moves files to the Trash and never deletes them for good. It also never changes a file in any other way.

- It works only inside the folders you add. It skips hidden files, `.git` folders and links.
- Right before moving a file, it checks that the file is still the one you reviewed. If the file was changed or moved in the meantime, Sorta leaves it alone.
- It reports a file as removed only after checking that the move worked.
- A file you marked Keep is never removed, and neither is a folder that holds one.

### On Windows

Windows deletes some files for good instead of keeping them in the Recycle Bin. Sorta therefore leaves these where they are:

- files on USB sticks, memory cards and network drives;
- files on a drive whose Recycle Bin is switched off;
- anything larger than the Recycle Bin, or more at once than it can hold;
- paths of 260 characters or more.

Removing a file from a folder that OneDrive or a similar service syncs also removes it from the cloud.

### On Android

Sorta asks for permissions only when it needs them:

- **Photos, videos and audio:** to show your media library.
- **All files access:** only to move documents to the system Trash, which Android allows no other way. Without it, documents can be viewed but stay where they are.

Android empties its Trash after 30 days. The app has no internet permission.

## Build from source

You need Node.js 22.13 or newer and pnpm 11.

```sh
pnpm install
pnpm dev          # start the desktop app with hot reload
pnpm dist:linux   # apps/desktop/release/Sorta-<version>-x86_64.AppImage
pnpm dist:win     # on Windows: apps/desktop/release/Sorta-Setup-<version>-x64.exe
```

The Android app also needs JDK 17 and the Android SDK (`ANDROID_HOME`, or `sdk.dir` in `apps/mobile/android/local.properties`):

```sh
pnpm build:android   # apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

### Make a release

1. Set the same new version in `package.json`, `apps/desktop/package.json` and `apps/mobile/package.json`.
2. Commit, then tag that commit on `main` and push the tag:

   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```

GitHub Actions then builds the three files and publishes them as a release. The Android app is signed with the key in the `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD` repository secrets; every update must use the same key.

## License

Sorta is free for any **noncommercial** use, under the [PolyForm Noncommercial License 1.0.0](LICENSE). That covers, for example, personal use, hobby projects, study, and use by schools, charities and public bodies. You may share Sorta and changed versions of it on the same terms, as long as the license and its `Required Notice` line go with them.

Using Sorta for a commercial purpose, such as selling it or building it into a paid product or service, is not allowed without written permission. To ask, open an issue.

This summary is for convenience only; the [LICENSE](LICENSE) file is what applies. Because it restricts commercial use, Sorta is source-available rather than open source.

### Third-party software

Sorta includes software by others, each under its own license:

- [Electron](https://www.electronjs.org/) and [React](https://react.dev/): MIT
- [PDF.js](https://mozilla.github.io/pdf.js/): Apache-2.0
- [Inter](https://rsms.me/inter/) typeface: SIL Open Font License 1.1
- [libheif-js](https://github.com/catdad-experiments/libheif-js), used by the desktop app for HEIC photos: LGPL-3.0
