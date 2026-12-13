// Puts the website together in site/dist: its own files, plus the logo, the
// wallpaper and the README screenshots, which stay in one place in the repo.
// The deploy workflow adds release.json afterwards.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = dirname(fileURLToPath(import.meta.url));
const repo = join(site, '..');
const dist = join(site, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'assets'), { recursive: true });

for (const file of ['index.html', 'style.css', 'main.js', 'fonts']) {
  cpSync(join(site, file), join(dist, file), { recursive: true });
}
cpSync(join(repo, 'apps/desktop/build/icon.png'), join(dist, 'assets/icon.png'));
cpSync(join(site, 'support-qr.svg'), join(dist, 'assets/support-qr.svg'));
cpSync(
  join(repo, 'packages/ui/src/design/assets/meadow-hd.webp'),
  join(dist, 'assets/meadow-hd.webp'),
);
cpSync(join(repo, '.github/readme'), join(dist, 'assets/shots'), { recursive: true });

console.log(`Website built in ${dist}`);
