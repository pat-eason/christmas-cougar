/**
 * Prints the box art and renders the three cases.
 *   node art/box/make.mjs           sheets, then Blender, into docs/media/boxes.jpg
 *   node art/box/make.mjs --sheets  just the paper
 * art/box/cover.png is the picture: node trailer/cg.mjs bake coverCat coverKid, then render cover.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from '../../trailer/lib/browser.mjs';
import { CACHE, ROOT, serve } from '../../trailer/lib/server.mjs';

const OUT = join(CACHE, 'box');
mkdirSync(OUT, { recursive: true });
const server = await serve();
const browser = await launch({ width: 1440, height: 1830 });
try {
  for (const name of ['cube', 'ps2', 'xbox']) {
    await browser.goto(`${server.url}/art/box/sheet.html?for=${name}`);
    await browser.eval(`Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode()), Promise.all(['cover.png', '/src/ui/kit/logo-cat.webp'].map((u) => { const i = new Image(); i.src = u; return i.decode(); }))]).then(() => new Promise((r) => setTimeout(r, 150)))`);
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, `${name}.png`), Buffer.from(data, 'base64'));
  }
} finally {
  await browser.close();
  await server.close();
}
if (!process.argv.includes('--sheets')) {
  const { stdout, stderr, status } = spawnSync('blender', ['-b', '--factory-startup', '-P', join(ROOT, 'art/box/cases.py'), '--', OUT, join(ROOT, 'docs/media/boxes.jpg')], { encoding: 'utf8', maxBuffer: 1 << 28 });
  console.log((stdout + stderr).split('\n').filter((l) => /Error|Traceback|line \d|Saved/.test(l)).join('\n'));
  if (status) process.exit(status);
}
