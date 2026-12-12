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

## Check

```sh
pnpm lint && pnpm typecheck && pnpm test
pnpm build
pnpm test:visual  # pixel comparison with the design prototype (needs Chrome)
pnpm test:e2e     # drives the real app on a temporary folder (needs Chrome, gio; ffmpeg, python3 optional)
```

`pnpm design:sync` regenerates the CSS, icons and images after the prototype changes.

## Keys

`←` Remove · `→` Keep · `Space` Skip · `Ctrl+Z` Undo · `Enter` Preview · `Esc` Close

## Documents

- [Product & technical spec](DataSweeper_Product_Spec.md) (Vietnamese)
- [UI design prototype](design/new-design-4.4/Sorta_4.4_Dark_Glass_HD.html): the source of truth for UX/UI
- [Architecture](docs/architecture.md)
- [Open design questions](docs/design-requests.md) (Vietnamese)
- [Working agreement](CLAUDE.md)
