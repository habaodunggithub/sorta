# Sorta — working agreement

Product name is **Sorta** (the spec calls it by the working name "DataSweeper").

## Sources of truth

1. `design/Sorta_Transparent_Logo.html` — UX/UI. Must be matched exactly. Only the **Meadow · Liquid Glass** theme is live; the other theme rules in that file are dead code. The lab chrome around `#app` (device switcher, demo footer) is not part of the product.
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
- Design vs spec: the card crops images (`cover`) as designed; the detail dialog shows the whole image (`contain`), per spec 5.3.
- Skipped items, per-folder removal and other undesigned features wait for the owner's design.

## Commands

`pnpm dev` · `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm build` · `pnpm test:visual` · `pnpm test:e2e` · `pnpm dist:linux` · `pnpm design:sync`

Run `pnpm build` before the visual and end-to-end tests. See `docs/architecture.md`.

## Design fidelity

- `renderer/src/design/` is generated. Never edit it; change the prototype and run `pnpm design:sync`.
- Keep the prototype's DOM structure and class names. Extra CSS goes in `styles/app.css` and only covers what a window or a real file needs.
- `pnpm test:visual` must pass. Intentional wording differences are listed in `removeDemoWording` in `tests/visual/compare.mjs`; do not raise the limits to hide a difference.

## Safety rules (never relax)

- Only touch files inside folders the user added. Do not follow symlinks. Skip hidden files and `.git`.
- A Remove decision never changes a file. Only the confirmed Review step does, and only via the system Trash.
- Re-check identity (size, mtime, inode) right before trashing. Never report success that was not verified.
- Never permanently delete, and never copy-then-delete as a fallback.
- Test destructive paths only against temporary fixture folders.

## Workflow

- Private GitHub repo `sorta`. `main` is always green.
- One branch per unit of work (`feat/…`, `fix/…`, `chore/…`) with a pull request. The owner reviews and merges; Claude does not merge or delete branches. Use merge commits so the individual commits stay.
- Conventional Commits with a scope: `type(scope): message`. Types: feat, fix, docs, style, refactor, perf, test, build, ci, chore. Scopes: core, main, preload, ui, app, repo, ci, docs, design.
- Update this file when a convention or decision changes.
