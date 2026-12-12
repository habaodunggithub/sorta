// Drives the built Electron app against a temporary folder, including real moves
// to the Trash. App data and Trash are redirected, so nothing of the user's is touched.
// Run `pnpm build` first, or set SORTA_APP to a packaged executable to test that.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { readdirSync, rmSync, writeFileSync } from 'node:fs';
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
  await page.setContent('<h1 style="font-size:64px">Quarterly report</h1><p>Real PDF page.</p>');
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
const heading = (page) => page.locator('.fileinfo strong').textContent();
const stat = (page, label) =>
  page.locator(`.statrow:has-text("${label}") b`).textContent().then(Number);
const step = (text) => console.log(`ok   ${text}`);
const nav = (page, label) => page.locator(`.nav button:has-text("${label}")`).click();
const press = async (page, button) => page.getByRole('button', { name: button }).click();
const close = (page) => page.getByRole('button', { name: 'Close', exact: true }).click();
const openSources = (page) => page.locator('.sourcebox > .sourcebtn').first().click();
const pickType = async (page, type) => {
  await page.locator('.sourcebox .filter').click();
  await page.locator(`.sourcebox [role=option]:has-text("${type}")`).click();
};

/** Goes through every card once, deciding each by name. */
async function swipeAll(page, decide) {
  const seen = [];
  while (await page.locator('.filecard').count()) {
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
  await page.locator('.filecard').waitFor();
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
