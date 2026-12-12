# Architecture

```text
packages/core          Pure TypeScript: kinds, decisions and undo, similarity, safety rules
apps/desktop/src
  main                 Scanner, SQLite store, Trash pipeline, file protocol
  preload              The typed bridge (shared/api.ts)
  renderer             React UI; design/ is generated from the prototype
```

`core` has no Node, DOM or Electron dependency so that a mobile app can reuse it.

## Processes

- The main process owns all file access and the database (`node:sqlite`).
- The renderer is sandboxed. It names files by ID only; `sorta://app/file/<id>` serves a file after checking it is unchanged and still inside its folder.
- Images are decoded and fingerprinted in a Web Worker with Chromium's codecs, so there are no native modules.

## Removing files

`confirmRemoval` → only items currently marked Remove → folder containment check → identity check (size, mtime, inode, device) → journal `in_progress` → `shell.trashItem` → verify the path is gone → journal result. A crash leaves `in_progress` rows that are settled on start and never retried.

A check followed by a move can never be atomic; the identity check runs immediately before the move to keep that window small.

## Known limits

- Not benchmarked with large libraries. Near-duplicate clustering is pairwise and runs on the UI thread.
- HEIC and TIFF cannot be previewed or compared.
- No disk thumbnail cache; grids decode the original images.
- Scans cannot be cancelled. New files appear after a restart or when a folder is added.
