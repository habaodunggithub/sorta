# Sorta — working agreement

Product name is **Sorta** (the spec calls it by the working name "DataSweeper").

## Sources of truth

1. `design/new-design-4.4/Sorta_4.4_Dark_Glass_HD.html` — UX/UI. Must be matched exactly, in light and dark. The wallpaper is `Sorta_Meadow_HD.webp` beside it. Only the **Meadow** theme is live; the other theme rules are dead code. The lab chrome around `#app`, the mobile layout and the demo-only controls (sample folders, "Preview design states") are not part of the desktop product. `design/Sorta_Transparent_Logo.html` is the superseded first version.
2. `DataSweeper_Product_Spec.md` — behaviour, safety rules, architecture.

When the two disagree, the design wins for look and interaction, the spec wins for data safety. Record the conflict under "Decisions" and tell the owner.

## Screens the design does not cover

The owner designs them; do not invent new screens. Keep the list in `docs/design-requests.md`. A stopgap is allowed only when the app cannot work without it, must reuse existing design components, and must be listed in that file.

## Decisions

- Stack: Electron + React + TypeScript. Mobile later (not started).
- Target platform: Linux first.
- UI language: English, as in the design.
- Inter is bundled: the design asks for it first, and it must look the same on every machine.
- Design vs spec: Similar mode preselects the suggested file to keep, as the prototype does. Spec 6.3 wants nothing selected by default. **Owner has not confirmed.** Nothing is removed without Review and confirmation either way.
- Frames follow the picture's own ratio (design 4.4), so nothing is cropped or letterboxed. This settles the earlier cover/contain conflict with spec 5.3.
- Light is the default; dark is a setting (design 4.4).
- Owner's changes to design 4.4 live in `styles/owner.css` (and `components/ownIcons.json`); the visual comparison applies them to the prototype too. They are: no stacked cards drawn under the swipe card, padding and aligned arrows on the sidebar source buttons, a sliders icon for Sort & filters, Remove, Undo and Keep pinned at the bottom at one width whatever the card's size, video controls below the picture (play/pause, back and forward 5 s, time line, mute) instead of a button on top of it, and the next file as a full card under the top one, at its own size and shrunk, growing into place as the top card is dragged away (the same element is then promoted, so nothing resizes); Sort & filters uses a glass menu, calendar and number stepper in place of system controls, which cannot be styled. A dragged card leans at most 10°, stays inside the window and stays as transparent as at rest (owner).
- Videos play in the card and the detail view; nothing autoplays.
- HEIC/HEIF is decoded by `libheif-js` (LGPL-3.0; keep its notice and mind the licence before distributing) and served to the UI as JPEG.
- "Open with another app" shows the applications registered for the file type and starts the chosen one with `gio launch`.
- "Choose folder" and "Add folder" open the system folder picker where the prototype offers sample folders.
- Direct subfolders of an added folder are items of kind Folders that can be removed as a whole (design 4.4). The spec does not cover this; the rules under Safety apply. **Owner has not confirmed** these rules.
- The inspector can also look inside a folder or ZIP the user picks, read-only, outside the added folders (design 4.4).

## Commands

`pnpm dev` · `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm build` · `pnpm test:visual` · `pnpm test:e2e` · `pnpm dist:linux` · `pnpm design:sync`

Run `pnpm build` before the visual and end-to-end tests. See `docs/architecture.md`.

## Design fidelity

- `renderer/src/design/` is generated. Never edit it; change the prototype and run `pnpm design:sync`.
- Keep the prototype's DOM structure and class names. Extra CSS goes in `styles/app.css` and only covers what a window or a real file needs.
- `hooks/useFitMedia.ts` started as the prototype's layout pass; it also sizes the waiting card and leaves room for the video controls.
- A panel inside anything with `backdrop-filter` cannot blur its own backdrop. Menus and calendars that open over a dialog are rendered outside it (`usePopover` with `floating`). Judge glass by a screenshot: the computed style does not show whether the blur works.
- `pnpm test:visual` must pass. Intentional wording differences are listed in `removeDemoWording` in `tests/visual/compare.mjs`; do not raise the limits to hide a difference.

## Safety rules (never relax)

- Only touch files inside folders the user added. Do not follow symlinks. Skip hidden files and `.git`.
- A Remove decision never changes a file. Only the confirmed Review step does, and only via the system Trash.
- Re-check identity (size, mtime, inode) right before trashing. Never report success that was not verified.
- Never permanently delete, and never copy-then-delete as a fallback.
- A subfolder is offered as one item only when nothing in it is hidden, a link, on another drive or unreadable. Its whole tree is verified again before it moves, and it never moves while a file inside is marked Keep.
- Never start a program or script, including through "Open with another app".
- Inspecting is read-only: ZIP central directory only, nothing extracted.
- Test destructive paths only against temporary fixture folders.

## Workflow

- Private GitHub repo `sorta`. `main` is always green.
- One branch per unit of work (`feat/…`, `fix/…`, `chore/…`) with a pull request. The owner reviews and merges; Claude does not merge or delete branches. Use merge commits so the individual commits stay.
- Conventional Commits with a scope: `type(scope): message`. Types: feat, fix, docs, style, refactor, perf, test, build, ci, chore. Scopes: core, main, preload, ui, app, repo, ci, docs, design.
- Update this file when a convention or decision changes.
