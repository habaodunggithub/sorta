# Sorta

*Keep what matters.* A local-first app for deciding which files to keep and which to remove, one card at a time.

- **Swipe mode:** one file, one decision (Keep / Remove / Skip / Undo).
- **Similar mode:** compare identical and near-identical files side by side.
- **Review:** nothing leaves your disk until you confirm, and removal goes to the system Trash.
- **Folders and archives:** look inside a folder or ZIP before deciding; a clean subfolder can be removed as a whole.

The desktop app targets Linux first. Mobile is not started.

## Run

Needs Node 22.13+ and pnpm 11.

```sh
pnpm install
pnpm dev          # start the app with hot reload
pnpm dist:linux   # build apps/desktop/release/Sorta-<version>-x86_64.AppImage
```

## Keys

`←` Remove · `→` Keep · `Space` Skip · `Ctrl+Z` Undo · `Enter` Preview · `Esc` Close
