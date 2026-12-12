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

## HEIC and other programs

Chromium cannot decode HEIC, so `sorta://app/file/<id>` answers with a JPEG made by `libheif-js` in a worker thread (`main/pictures.ts`): one decode at a time, newest request first, recent results cached in memory. Cards, thumbnails and near-duplicate comparison therefore need no special case.

`main/openWith.ts` lists the applications registered for a file's type (`gio`) and launches the chosen desktop file. Variables that an AppImage points into itself are removed first, or the started program would load the wrong libraries.

## Removing files

`preflight` fills the warnings of the confirmation dialog. `confirmRemoval` → only items currently marked Remove, folders first → containment check → kept-file and write-permission check → identity check (size, mtime, inode, device) → journal `in_progress` → `shell.trashItem` → verify the path is gone → journal result. Each item is reported as moved, failed or changed. A crash leaves `in_progress` rows that are settled on start and never retried.

A subfolder's identity is a digest over every entry below it (name, type, size, mtime, inode), taken by the same walk during the scan and again right before the move (`main/walk.ts`).

## Looking inside

`main/inspect.ts` lists a folder, or reads a ZIP's central directory without decompressing. The renderer only ever names scanned items by ID; other containers are chosen in a native dialog opened by the main process.

A check followed by a move can never be atomic; the identity check runs immediately before the move to keep that window small.

## Known limits

- Not benchmarked with large libraries. Near-duplicate clustering is pairwise and runs on the UI thread.
- TIFF cannot be previewed or compared. HEIC takes about a second per 12 MP picture, so comparing a large HEIC library is slow the first time.
- Video playback depends on the codecs the computer can decode (HEVC needs hardware support).
- No disk thumbnail cache; grids decode the original images.
- ZIP64 and multi-volume ZIPs cannot be listed; 7z, RAR and tar cannot be looked into.
- New files appear after a rescan or a restart; folders are not watched.
- Every subfolder is read in full at each scan to identify it.
