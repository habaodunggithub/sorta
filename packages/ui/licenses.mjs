import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = createRequire(import.meta.url);

/** Where a package lives, found from the given resolver. */
function packageDir(require, name) {
  return dirname(require.resolve(`${name}/package.json`));
}

function notice(dir) {
  const { name, version, license, homepage } = JSON.parse(
    readFileSync(join(dir, 'package.json'), 'utf8'),
  );
  const text = readFileSync(join(dir, 'LICENSE'), 'utf8').trim();
  const title = `${name} ${version} (${license})`;
  return [title, '='.repeat(title.length), homepage ?? '', '', text].join('\n');
}

/**
 * Puts Sorta's license and the licenses of the libraries bundled into the build
 * under licenses/, so every copy of the app carries them.
 *
 * @param {{ also?: string[], notes?: string[] }} options
 *   also: more bundled packages, resolved from the app being built;
 *   notes: lines for libraries that are not npm packages.
 */
export function licenses({ also = [], notes = [] } = {}) {
  const app = createRequire(join(process.cwd(), 'package.json'));
  const reactDom = packageDir(here, 'react-dom');
  const dirs = [
    packageDir(here, 'react'),
    reactDom,
    packageDir(createRequire(join(reactDom, 'package.json')), 'scheduler'),
    packageDir(here, 'pdfjs-dist'),
    packageDir(here, '@fontsource-variable/inter'),
    ...also.map((name) => packageDir(app, name)),
  ];
  return {
    name: 'sorta-licenses',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'licenses/LICENSE.txt',
        source: readFileSync(fileURLToPath(new URL('../../LICENSE', import.meta.url))),
      });
      const parts = [
        'Sorta includes the following third-party software, each under its own license.',
        ...notes.map((note) => `- ${note}`),
        ...dirs.map(notice),
      ];
      this.emitFile({
        type: 'asset',
        fileName: 'licenses/THIRD_PARTY_NOTICES.txt',
        source: `${parts.join('\n\n')}\n`,
      });
    },
  };
}
