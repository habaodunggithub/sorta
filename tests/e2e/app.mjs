// Drives the built Electron app against a temporary folder, including a real move
// to the Trash. App data and Trash are redirected, so nothing of the user's is touched.
// Run `pnpm build` first, or set SORTA_APP to a packaged executable to test that.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { copyFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron, chromium } from 'playwright-core';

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

async function createFixtures() {
  const html = readFileSync(join(root, 'design/Sorta_Transparent_Logo.html'), 'utf8');
  const image = (name) =>
    Buffer.from(html.match(new RegExp(`"${name}": "data:image/jpeg;base64,([^"]+)"`))[1], 'base64');
  writeFileSync(join(library, 'burst_1.jpg'), image('similar0'));
  writeFileSync(join(library, 'burst_2.jpg'), image('similar1'));
  writeFileSync(join(library, 'dune.jpg'), image('dune'));
  writeFileSync(join(library, 'night.jpg'), image('night'));
  writeFileSync(join(library, 'notes.txt'), 'Meeting notes\nTiếng Việt có dấu.\n');
  copyFileSync(join(library, 'notes.txt'), join(library, 'notes copy.txt'));
  writeFileSync(join(library, '.hidden.txt'), 'never listed');

  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.setContent('<h1 style="font-size:64px">Quarterly report</h1><p>Real PDF page.</p>');
  await page.pdf({ path: join(library, 'report.pdf') });
  await browser.close();

  try {
    execFileSync(
      'ffmpeg',
      [
        ...['-f', 'lavfi', '-i', 'testsrc=duration=3:size=640x360:rate=15'],
        ...['-pix_fmt', 'yuv420p', '-c:v', 'libvpx', join(library, 'clip.webm')],
      ],
      { stdio: 'ignore' },
    );
  } catch {
    console.log('ffmpeg not available: skipping the video fixture');
  }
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
    if (message.type() === 'error') problems.push(message.text());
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

try {
  await createFixtures();
  const total = readdirSync(library).filter((name) => !name.startsWith('.')).length;
  let { app, page } = await launch();

  await page.getByText('Choose a folder.').waitFor();
  await page.getByRole('button', { name: 'Add folder' }).click();
  await page.locator('.filecard').waitFor();
  assert.equal(await page.locator('.progressnum').textContent(), `0 / ${total}`);
  step(`added a folder with ${total} visible files`);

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
  assert.equal(await stat(page, 'Skipped'), total);
  step('previewed and skipped every file with the keyboard');
  for (let i = 0; i < total; i++) await page.keyboard.press('Control+z');
  assert.equal(await stat(page, 'Skipped'), 0);
  step('undid every decision');

  await page.locator('.nav button:has-text("Similar")').click();
  await page.locator('.similarcard').first().waitFor({ timeout: 20000 });
  await shot(page, 'similar');
  const groups = [];
  while (await page.locator('.similarcard').count()) {
    groups.push((await page.locator('.similarcard strong').allTextContents()).sort());
    await page.getByRole('button', { name: 'Skip group' }).click();
    await page.waitForTimeout(100);
  }
  assert.deepEqual(groups.sort(), [
    ['burst_1.jpg', 'burst_2.jpg'],
    ['notes copy.txt', 'notes.txt'],
  ]);
  step('found the near-duplicate photos and the identical text files only');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');

  // Keep one of each group, sending the other to Review.
  await page.locator('.similarcard').first().waitFor();
  await page.getByRole('button', { name: /Keep selected/ }).click();
  await page.locator('.similarcard').first().waitFor();
  await page.getByRole('button', { name: /Keep selected/ }).click();
  assert.equal(await stat(page, 'To remove'), 2);
  assert.equal(readdirSync(library).length, total + 1);
  step('marked two files; nothing on disk changed yet');

  await app.close();
  ({ app, page } = await launch());
  await page.locator('.nav .count').waitFor();
  assert.equal(await stat(page, 'To remove'), 2);
  step('decisions survived a restart');

  await page.locator('.nav button:has-text("Review")').click();
  const marked = await page.locator('.reviewrow strong').allTextContents();
  await shot(page, 'review');
  // One marked file is edited after review: it must be left alone.
  const [edited, removed] = marked;
  writeFileSync(join(library, edited), 'edited after it was reviewed');
  await page.getByRole('button', { name: /Confirm \(2\)/ }).click();
  await shot(page, 'confirm');
  await page.getByRole('button', { name: 'Move to Trash' }).click();
  await page.locator('.toast').waitFor();
  assert.match(await page.locator('.toast').textContent(), /1 moved to Trash · 1 changed/);
  assert.ok(!existsSync(join(library, removed)), 'removed file is gone from the folder');
  assert.deepEqual(readdirSync(trash), [removed], 'and is in the Trash');
  assert.ok(existsSync(join(library, edited)), 'edited file stays');
  step('moved one file to the Trash and protected the edited one');
  await shot(page, 'done');

  await app.close();
  assert.deepEqual(problems, [], 'no errors in the window');
  console.log('All end-to-end checks passed.');
} finally {
  if (problems.length) console.log('Window errors:', problems.slice(0, 10));
  rmSync(sandbox, { recursive: true, force: true });
}
