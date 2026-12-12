// Drives the built Electron app against a temporary folder, including real moves
// to the Trash. App data and Trash are redirected, so nothing of the user's is touched.
// Run `pnpm build` first, or set SORTA_APP to a packaged executable to test that.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron, chromium } from 'playwright-core';
import { sampleImage } from '../design.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const appDir = join(root, 'apps/desktop');
const output = join(root, 'tests/visual/output');
const electron = createRequire(join(appDir, 'package.json'))('electron');

// Under the home folder: system Trash does not work on tmpfs.
const sandbox = mkdtempSync(join(homedir(), 'sorta-e2e-'));
const library = join(sandbox, 'library');
const data = join(sandbox, 'data');
const trash = join(data, 'Trash/files');
mkdirSync(library);
mkdirSync(data);
mkdirSync(output, { recursive: true });

const put = (path, content) => {
  mkdirSync(join(library, path, '..'), { recursive: true });
  writeFileSync(join(library, path), content);
};

function optional(command, args, what) {
  try {
    execFileSync(command, args, { stdio: 'ignore' });
  } catch {
    console.log(`${command} not available: skipping the ${what} fixture`);
  }
}

async function createFixtures() {
  put('burst_1.jpg', sampleImage('similar0'));
  put('burst_2.jpg', sampleImage('similar1'));
  put('dune.jpg', sampleImage('dune'));
  put('broken.heic', 'not a picture');
  put('notes.txt', 'Meeting notes\nTiếng Việt có dấu.\n');
  copyFileSync(join(library, 'notes.txt'), join(library, 'notes copy.txt'));
  put('.hidden.txt', 'never listed');
  // Offered as a folder: everything in it is visible.
  put('old project/docs/brief.txt', 'brief');
  put('old project/readme.txt', 'readme');
  // Offered as a folder, but one of its files will be kept.
  put('mixed/keep-this.txt', 'precious');
  put('mixed/drop.txt', 'draft');
  // Never offered as a folder: moving it would take the hidden history along.
  put('repo/.git/config', 'x');
  put('repo/main.ts', 'export {};');
  optional(
    'python3',
    ['-m', 'zipfile', '-c', join(library, 'bundle.zip'), join(library, 'mixed')],
    'ZIP',
  );

  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  const line =
    'Quarterly figures: revenue 1,204; costs 988; margin 17.9%. Small print stays legible.';
  await page.setContent(
    `<h1 style="font-size:40px">Quarterly report</h1>${`<p style="font-size:11px">${line}</p>`.repeat(40)}`,
  );
  await page.pdf({ path: join(library, 'report.pdf') });
  await browser.close();

  const source = (graph) => ['-f', 'lavfi', '-i', graph];
  optional(
    'ffmpeg',
    [
      ...source('testsrc=duration=3:size=640x360:rate=15'),
      '-pix_fmt',
      'yuv420p',
      '-c:v',
      'libvpx',
      join(library, 'clip.webm'),
    ],
    'video',
  );
  optional('ffmpeg', [...source('sine=duration=1'), join(library, 'voice.wav')], 'audio');
  // What an iPhone records: H.264 and AAC in a QuickTime file, held upright.
  optional(
    'ffmpeg',
    [
      ...source('testsrc=duration=20:size=360x640:rate=30'),
      ...source('sine=duration=20'),
      ...['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
      join(library, 'iphone.mov'),
    ],
    'iPhone video',
  );
  copyFileSync(join(appDir, 'test/fixtures/sample.heic'), join(library, 'photo.heic'));
  registerTestViewer();
}

/** An application that only notes what it was asked to open. */
const opened = join(sandbox, 'opened.txt');
function registerTestViewer() {
  const script = join(sandbox, 'viewer.sh');
  writeFileSync(script, `printf '%s' "$1" > '${opened}'\n`);
  mkdirSync(join(data, 'applications'), { recursive: true });
  writeFileSync(
    join(data, 'applications/sorta-test-viewer.desktop'),
    `[Desktop Entry]\nType=Application\nName=Sorta Test Viewer\nExec=/bin/sh ${script} %f\n`,
  );
  mkdirSync(join(sandbox, 'config'), { recursive: true });
  writeFileSync(
    join(sandbox, 'config/mimeapps.list'),
    '[Added Associations]\nimage/heif=sorta-test-viewer.desktop;\nimage/heic=sorta-test-viewer.desktop;\n',
  );
}

const problems = [];

async function launch() {
  const app = await _electron.launch({
    executablePath: process.env.SORTA_APP ?? electron,
    // Headless: no window on screen, and nothing stalls when it would be hidden.
    args: [
      ...(process.env.SORTA_APP ? [] : [appDir]),
      '--ozone-platform=headless',
      ...(process.env.CI ? ['--no-sandbox'] : []),
    ],
    env: {
      ...process.env,
      XDG_CONFIG_HOME: join(sandbox, 'config'),
      XDG_DATA_HOME: data,
      ELECTRON_TRASH: 'gio',
    },
  });
  const page = await app.firstWindow();
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    // The deliberately broken picture is expected to fail to load.
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) {
      problems.push(message.text());
    }
  });
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, library);
  return { app, page };
}

const shot = async (page, name) => {
  await page.waitForTimeout(2100);
  await page.screenshot({ path: join(output, `e2e-${name}.png`) });
};
const heading = (page) => page.locator('.filecard:not(.under) .fileinfo strong').textContent();
const stat = (page, label) =>
  page.locator(`.statrow:has-text("${label}") b`).textContent().then(Number);
const step = (text) => console.log(`ok   ${text}`);
const nav = (page, label) => page.locator(`.nav button:has-text("${label}")`).click();
const press = async (page, button) => page.getByRole('button', { name: button }).click();
const close = (page) => page.getByRole('button', { name: 'Close', exact: true }).click();
const openSources = (page) => page.locator('.sourcebox > .sourcebtn').first().click();
/** Skips cards until the named one is shown. */
async function skipTo(page, name, limit) {
  for (let i = 0; i < limit && (await heading(page)) !== name; i++) {
    await page.keyboard.press('Space');
  }
  assert.equal(await heading(page), name);
}
const undoSkips = async (page) => {
  while (await stat(page, 'Skipped')) await page.keyboard.press('Control+z');
};
const pickType = async (page, type) => {
  await page.locator('.sourcebox .filter').click();
  await page.locator(`.sourcebox [role=option]:has-text("${type}")`).click();
};

/** Goes through every card once, deciding each by name. */
async function swipeAll(page, decide) {
  const seen = [];
  while (await page.locator('.filecard:not(.under)').count()) {
    const name = await heading(page);
    assert.ok(!seen.includes(name), `the card for ${name} did not move on`);
    seen.push(name);
    await page.keyboard.press(decide(name));
    await page.waitForTimeout(80);
  }
  return seen;
}

try {
  await createFixtures();
  const visible = readdirSync(library, { recursive: true, withFileTypes: true }).filter(
    (entry) =>
      entry.isFile() &&
      !entry.name.startsWith('.') &&
      !entry.parentPath.includes(`${library}/repo/.git`),
  ).length;
  // Plus the two subfolders that may be moved as a whole.
  const total = visible + 2;
  let { app, page } = await launch();

  await page.getByText('Start with a folder.').waitFor();
  await shot(page, 'welcome');
  await press(page, 'Choose folder');
  await page.locator('.filecard:not(.under)').waitFor();
  assert.equal(await page.locator('.progressnum').textContent(), `0 / ${total}`);
  step(`added a folder with ${total} entries`);

  // Visit every card, checking that each kind of preview renders.
  const seen = [];
  for (let i = 0; i < total; i++) {
    const name = await heading(page);
    seen.push(name);
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(output, `e2e-card-${name}.png`) });
    await page.keyboard.press('Space');
  }
  assert.equal(new Set(seen).size, total);
  assert.ok(seen.includes('old project') && seen.includes('mixed'));
  assert.ok(!seen.includes('repo') && !seen.includes('.hidden.txt'));
  await page.getByText('A little more room.').waitFor();
  await shot(page, 'finished');
  await press(page, /Revisit skipped/);
  assert.equal(await stat(page, 'Skipped'), 0);
  step('previewed and skipped every entry, then brought the skipped ones back');
  for (let i = 0; i <= total; i++) await page.keyboard.press('Control+z');
  assert.equal(await stat(page, 'Skipped'), 0);
  assert.equal(await page.locator('.progressnum').textContent(), `0 / ${total}`);
  step('undid every decision');

  await pickType(page, 'Folders');
  await press(page, /Browse contents/);
  await page.locator('.tree-row').first().waitFor();
  await press(page, 'Expand all');
  assert.ok((await page.locator('.tree-row').count()) >= 2);
  await shot(page, 'inspector-folder');
  await close(page);
  if (existsSync(join(library, 'bundle.zip'))) {
    await pickType(page, 'Archives');
    await press(page, /Browse contents/);
    await page.locator('.tree-row').first().waitFor();
    assert.match(await page.locator('.structure-sub p').textContent(), /^2 files/);
    await shot(page, 'inspector-zip');
    await close(page);
  }
  step('looked inside a folder and a ZIP');

  await pickType(page, 'Images');
  for (let i = 0; i < total && (await heading(page)) !== 'dune.jpg'; i++) {
    await page.keyboard.press('Space');
  }
  await press(page, 'Open preview');
  await page.locator('.preview-meta .meta-row:has-text("×")').waitFor();
  await press(page, 'Zoom in');
  assert.equal(await page.locator('.zoom-label').textContent(), '125%');
  await shot(page, 'preview');
  await close(page);
  while (await stat(page, 'Skipped')) await page.keyboard.press('Control+z');
  await pickType(page, 'All files');
  step('opened the detail view and zoomed');

  // Dragging: the card leans, stays inside the window and uncovers the next file.
  const top = page.locator('.filecard:not(.under)');
  const waiting = page.locator('.filecard.under');
  const first = await heading(page);
  const card = await top.boundingBox();
  const grab = { x: card.x + card.width / 2, y: card.y + card.height - 30 };
  const holdAt = async (dx) => {
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x + dx, grab.y, { steps: 8 });
    await page.waitForTimeout(200);
  };
  const overflow = () =>
    page.evaluate(() => {
      const root = document.documentElement;
      return [root.scrollWidth - innerWidth, root.scrollHeight - innerHeight];
    });
  // Layout size and painted size of the waiting card.
  const measure = () =>
    waiting.evaluate((el) => [el.offsetWidth, el.offsetHeight, el.getBoundingClientRect().width]);
  const resting = await overflow();
  assert.equal(await waiting.isVisible(), false);
  const [ownWidth, ownHeight, shrunk] = await measure();
  assert.ok(shrunk < ownWidth * 0.95, 'the next card waits smaller than it will be');
  await holdAt(100);
  const [, , halfway] = await measure();
  assert.ok(halfway > shrunk && halfway < ownWidth, 'and grows as the top card leaves');
  await page.mouse.move(grab.x + 600, grab.y, { steps: 8 });
  await page.waitForTimeout(200);
  await waiting.waitFor();
  const upcoming = await waiting.locator('.fileinfo strong').textContent();
  assert.notEqual(upcoming, first);
  assert.deepEqual(await overflow(), resting, 'no new scroll bars');
  const lean = await top.evaluate((el) => {
    const { a, b } = new DOMMatrix(getComputedStyle(el).transform);
    return (Math.atan2(b, a) * 180) / Math.PI;
  });
  assert.ok(lean > 5 && lean <= 10.5, `the card leans ${lean} degrees`);
  await page.screenshot({ path: join(output, 'e2e-dragging.png') });
  // The element waiting underneath is the one that ends up on top, unchanged.
  await waiting.evaluate((el) => (el.dataset.marked = 'yes'));
  await page.mouse.up();
  await page.waitForTimeout(600);
  assert.equal(await heading(page), upcoming, 'the file underneath is the one that follows');
  assert.equal(await top.getAttribute('data-marked'), 'yes');
  const promoted = await top.evaluate((el) => [el.offsetWidth, el.offsetHeight]);
  assert.deepEqual(promoted, [ownWidth, ownHeight], 'at the size it already had');
  assert.equal(await stat(page, 'Kept'), 1);
  await page.keyboard.press('Control+z');
  // A short drag goes back without deciding.
  await holdAt(-40);
  await page.mouse.up();
  await page.waitForTimeout(500);
  assert.equal(await heading(page), first);
  assert.equal(await stat(page, 'To remove'), 0);
  assert.equal(await waiting.isVisible(), false);
  // A key pressed while the card flies off must not decide the file after it too.
  await holdAt(-600);
  await page.mouse.up();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(600);
  assert.equal(await page.locator('.progressnum').textContent(), `1 / ${total}`);
  await page.keyboard.press('Control+z');
  step('dragged the card: the next one grows into place and only one decision is made');

  // The buttons do not move from one card to the next, and no card reaches them.
  const places = new Set();
  const visitAll = async () => {
    const top = page.locator('.filecard:not(.under)');
    for (let i = 0; i < total; i++) {
      await page.waitForTimeout(450);
      const buttons = await page.locator('.main > .actions').boundingBox();
      places.add([buttons.x, buttons.y, buttons.width].map(Math.round).join(' '));
      const name = await heading(page);
      const card = await top.boundingBox();
      assert.ok(card.y + card.height <= buttons.y, `${name} stays above the buttons`);
      const under = page.locator('.filecard.under');
      if (await under.count()) {
        const [deckY, size] = await under.evaluate((c) => [
          c.parentElement.getBoundingClientRect().top,
          c.offsetHeight,
        ]);
        assert.ok(deckY + size <= buttons.y, `the card after ${name} will fit too`);
      }
      const view = await page.evaluate(() => innerHeight);
      assert.ok(buttons.y + buttons.height <= view, 'the buttons are inside the window');
      await page.keyboard.press('Space');
    }
  };
  await visitAll();
  assert.equal(places.size, 1, `the buttons moved: ${[...places].join(' | ')}`);
  await undoSkips(page);
  step('kept the buttons in one place under every card');

  await pickType(page, 'Images');
  await skipTo(page, 'photo.heic', total);
  const picture = page.locator('.filecard:not(.under) img');
  await page.waitForFunction(
    () => document.querySelector('.filecard:not(.under) img')?.naturalWidth > 0,
  );
  assert.equal(await picture.evaluate((img) => img.naturalWidth), 1200);
  await shot(page, 'heic');
  await press(page, 'Open preview');
  await page.locator('.meta-row:has-text("1200 × 900")').waitFor();
  await press(page, 'Open with another app');
  await page.locator('.modal[aria-label="Open with"] .sourcebtn').first().waitFor();
  await shot(page, 'open-with');
  await press(page, /Sorta Test Viewer/);
  for (let i = 0; i < 50 && !existsSync(opened); i++) await page.waitForTimeout(100);
  assert.equal(readFileSync(opened, 'utf8'), join(library, 'photo.heic'));
  await close(page);
  await undoSkips(page);
  step('showed a HEIC picture and opened it with a chosen application');

  if (existsSync(join(library, 'iphone.mov'))) {
    await pickType(page, 'Videos');
    await skipTo(page, 'iphone.mov', total);
    const video = page.locator('.filecard:not(.under) video');
    await page.waitForFunction(
      () => document.querySelector('.filecard:not(.under) video')?.videoWidth > 0,
    );
    await shot(page, 'video-poster');
    const frame = await page.locator('.filecard:not(.under) > .preview').boundingBox();
    const bar = await page.locator('.filecard:not(.under) .videobar').boundingBox();
    assert.ok(bar.y >= frame.y + frame.height, 'the controls are below the picture');
    const at = () => video.evaluate((v) => v.currentTime);
    const paused = () => video.evaluate((v) => v.paused);

    await press(page, 'Play video');
    await page.waitForTimeout(1500);
    const state = await video.evaluate((v) => [v.paused, v.muted, v.currentTime > 0.8]);
    assert.deepEqual(state, [false, false, true], 'the video plays, with sound');
    await shot(page, 'video-playing');
    await press(page, 'Pause video');
    assert.equal(await paused(), true);
    // The signs sit in the middle of their button.
    const button = await page.locator('.filecard:not(.under) .videobar .play').boundingBox();
    const sign = await page.locator('.filecard:not(.under) .videobar .play path').boundingBox();
    const offset = sign.x + sign.width / 2 - (button.x + button.width / 2);
    assert.ok(Math.abs(offset) <= 2, `the triangle is ${offset}px off centre`);

    const before = await at();
    await press(page, 'Forward 5 seconds');
    assert.ok(Math.abs((await at()) - before - 5) < 0.3);
    await press(page, 'Back 5 seconds');
    assert.ok(Math.abs((await at()) - before) < 0.3);
    await press(page, 'Back 5 seconds');
    assert.equal(await at(), 0);
    await press(page, 'Mute');
    await press(page, 'Play video');
    assert.equal(await video.evaluate((v) => v.muted), true);
    await press(page, 'Pause video');
    await press(page, 'Unmute');

    // Dragging the time line seeks, and must not decide anything.
    const line = await page.locator('.filecard:not(.under) .videoseek input').boundingBox();
    await page.mouse.move(line.x + 4, line.y + line.height / 2);
    await page.mouse.down();
    await page.mouse.move(line.x + line.width * 0.75, line.y + line.height / 2, { steps: 8 });
    await page.mouse.up();
    assert.ok((await at()) > 10, 'the time line seeks');
    assert.equal(await heading(page), 'iphone.mov');
    assert.equal(await stat(page, 'Kept'), 0);
    // Opening the detail view silences the card behind it.
    await press(page, 'Play video');
    await press(page, 'Open preview');
    await page.locator('.preview-modal video').waitFor();
    assert.equal(await paused(), true);
    await page.getByRole('dialog').getByRole('button', { name: 'Play video' }).click();
    await page.waitForTimeout(600);
    const inDialog = await page.locator('.preview-modal video').evaluate((v) => v.currentTime);
    assert.ok(inDialog > 0.2, 'and plays there');
    await shot(page, 'video-detail');
    await close(page);
    await undoSkips(page);
    step('played an iPhone video in the card and in the detail view');
  }

  await pickType(page, 'PDF');
  await press(page, 'Open preview');
  const canvas = page.locator('.preview-modal canvas');
  await canvas.waitFor();
  const size = () =>
    canvas.evaluate((c) => ({ pixels: c.width, shown: c.getBoundingClientRect().width }));
  await page.waitForTimeout(500);
  const fit = await size();
  assert.ok(fit.pixels >= fit.shown * 1.9, 'drawn at twice the shown size');
  await shot(page, 'pdf');
  for (let i = 0; i < 4; i++) await press(page, 'Zoom in');
  await page.waitForTimeout(800);
  const enlarged = await size();
  assert.ok(enlarged.shown > fit.shown * 1.9, 'the page grows');
  assert.ok(enlarged.pixels >= enlarged.shown * 1.9, 'and is drawn again, not stretched');
  await shot(page, 'pdf-200');
  const view = page.locator('.preview-modal .docpreview');
  const area = await view.boundingBox();
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  await page.mouse.down();
  await page.mouse.move(area.x + 20, area.y + 20, { steps: 5 });
  await page.mouse.up();
  assert.ok(await view.evaluate((v) => v.scrollLeft + v.scrollTop > 0), 'and can be dragged');
  await shot(page, 'pdf-zoomed');
  await close(page);
  await pickType(page, 'All files');
  step('read a PDF sharply at 200% and dragged around it');

  // Sort & filters uses glass controls only.
  const shown = async () =>
    Number((await page.locator('.footer span:first-child').textContent()).match(/(\d+) files/)[1]);
  const filters = () => page.locator('.sourcebox .filtersbtn').click();
  const dialog = page.getByRole('dialog', { name: 'Sort & filters' });
  await filters();
  assert.equal(await dialog.locator('select, input[type=date]').count(), 0);
  const sort = dialog.locator('.field .filter').first();
  await sort.click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(output, 'e2e-filters-sort.png') });
  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(), 1, 'Escape closes the menu, not the dialog');
  await sort.click();
  // The menu floats outside the dialog, where it can blur what is behind it.
  await page.getByRole('option', { name: 'Largest first' }).click();
  assert.match(await sort.textContent(), /Largest first/);

  const minimum = dialog.getByRole('spinbutton', { name: 'Minimum size' });
  await dialog.getByRole('button', { name: 'Increase Minimum size' }).click();
  await dialog.getByRole('button', { name: 'Increase Minimum size' }).click();
  assert.equal(await minimum.inputValue(), '2');
  await dialog.getByRole('button', { name: 'Decrease Minimum size' }).click();
  await dialog.getByRole('button', { name: 'Decrease Minimum size' }).click();
  await dialog.getByRole('button', { name: 'Decrease Minimum size' }).click();
  assert.equal(await minimum.inputValue(), '0', 'never below zero');

  const date = dialog.getByRole('button', { name: 'Modified on or after' });
  await date.click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(output, 'e2e-filters-date.png') });
  await page.getByRole('button', { name: 'Next year' }).click();
  await page.locator('.calendar [data-day]:not(.other)').first().click();
  assert.doesNotMatch(await date.textContent(), /Any date/);
  await dialog.getByRole('button', { name: 'Apply filters' }).click();
  assert.equal(await shown(), 0, 'nothing is that recent');
  await filters();
  await date.click();
  await page.getByRole('button', { name: 'Today' }).click();
  await dialog.getByRole('button', { name: 'Apply filters' }).click();
  assert.equal(await shown(), total);
  await filters();
  await dialog.getByRole('button', { name: 'Reset' }).click();
  step('sorted and filtered with the glass menu, stepper and calendar');

  await nav(page, 'Similar');
  await page.locator('.similarcard').first().waitFor({ timeout: 20000 });
  await shot(page, 'similar');
  await press(page, 'Compare 2 files');
  await page.locator('.compare-grid .preview').nth(1).waitFor();
  await shot(page, 'compare');
  await close(page);
  await press(page, 'Find groups');
  assert.ok((await page.locator('.modal .sourcebtn').count()) >= 2);
  await close(page);
  const groups = [];
  while (await page.locator('.similarcard').count()) {
    groups.push((await page.locator('.similarcard strong').allTextContents()).sort());
    await press(page, 'Skip group');
    await page.waitForTimeout(100);
  }
  assert.deepEqual(groups.sort(), [
    ['burst_1.jpg', 'burst_2.jpg'],
    ['notes copy.txt', 'notes.txt'],
  ]);
  step('found the near-duplicate photos and the identical text files only');
  for (let i = 0; i < groups.length; i++) await page.keyboard.press('Control+z');

  await press(page, 'Settings');
  await page.locator('.setting-row input').check();
  await close(page);
  await nav(page, 'Swipe');
  // Space still skips after a dialog was opened and closed by mouse.
  const before = await heading(page);
  await page.keyboard.press('Space');
  assert.notEqual(await heading(page), before);
  assert.equal(await page.locator('.modal').count(), 0);
  await page.keyboard.press('Control+z');

  // Keep a file first; once its folder is marked, it would no longer be offered.
  await pickType(page, 'Text');
  for (let i = 0; i < total && (await heading(page)) !== 'keep-this.txt'; i++) {
    await page.keyboard.press('Space');
  }
  await page.keyboard.press('ArrowRight');
  await pickType(page, 'All files');
  const wanted = {
    'old project': 'ArrowLeft',
    mixed: 'ArrowLeft',
    'dune.jpg': 'ArrowLeft',
    'notes copy.txt': 'ArrowLeft',
  };
  await swipeAll(page, (name) => wanted[name] ?? 'Space');
  assert.equal(await stat(page, 'To remove'), 4);
  assert.equal(readdirSync(library).filter((n) => !n.startsWith('.')).length > 0, true);
  assert.ok(existsSync(join(library, 'old project/readme.txt')));
  step('marked two files and two folders; nothing on disk changed');

  await app.close();
  ({ app, page } = await launch());
  await page.locator('.nav .count').waitFor();
  assert.equal(await stat(page, 'To remove'), 4);
  assert.match(await page.locator('.app').getAttribute('class'), /dark/);
  step('decisions and the dark theme survived a restart');

  await nav(page, 'Review');
  await page.locator('.reviewrow').first().waitFor();
  assert.match(await page.locator('.reviewrow:has-text("mixed")').textContent(), /Contains kept/);
  await shot(page, 'review');
  // One marked file is edited after review: it must be left alone.
  put('notes copy.txt', 'edited after it was reviewed');
  await press(page, /Confirm \(4\)/);
  await page.getByText('1 item cannot be moved').waitFor();
  await page.getByText('2 folders will be moved').waitFor();
  await shot(page, 'confirm');
  await press(page, 'Move to Trash');
  await page.locator('.result-row').first().waitFor();
  await shot(page, 'results');
  const outcomes = Object.fromEntries(
    await page
      .locator('.result-row')
      .evaluateAll((rows) =>
        rows.map((row) => [
          row.querySelector('div b').textContent,
          row.querySelector(':scope > b').textContent,
        ]),
      ),
  );
  assert.deepEqual(outcomes, {
    'old project': 'Moved',
    'dune.jpg': 'Moved',
    mixed: 'Failed',
    'notes copy.txt': 'Changed',
  });
  assert.ok(!existsSync(join(library, 'old project')), 'the folder left');
  assert.deepEqual(readdirSync(trash).sort(), ['dune.jpg', 'old project']);
  assert.ok(existsSync(join(trash, 'old project/docs/brief.txt')), 'whole, in the Trash');
  assert.ok(existsSync(join(library, 'mixed/keep-this.txt')), 'a kept file stays');
  assert.ok(existsSync(join(library, 'notes copy.txt')), 'an edited file stays');
  step('moved a file and a folder to the Trash; kept and edited files were protected');
  await press(page, 'Done');

  await openSources(page);
  await page.locator('.source-row input').uncheck();
  await close(page);
  await nav(page, 'Swipe');
  const footer = () => page.locator('.footer span:first-child').textContent();
  const shallow = Number((await footer()).match(/(\d+) files/)[1]);
  await openSources(page);
  await page.locator('.source-row input').check();
  await press(page, /Remove library/);
  await close(page);
  await page.getByText('Start with a folder.').waitFor();
  assert.ok(shallow < total - 2);
  assert.ok(existsSync(join(library, 'mixed/drop.txt')));
  step('switched subfolders off, then removed the source without touching files');
  await shot(page, 'done');

  await app.close();
  assert.deepEqual(problems, [], 'no errors in the window');
  console.log('All end-to-end checks passed.');
} finally {
  if (problems.length) console.log('Window errors:', problems.slice(0, 10));
  rmSync(sandbox, { recursive: true, force: true });
}
