/** Plays each gameplay shot in the real game and saves every frame. */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { launch } from './lib/browser.mjs';
import { CACHE, ROOT, serve } from './lib/server.mjs';

/** `only` names shots to redo; `every` saves one frame in N, for quick looks. */
export async function capture(only = [], every = 1) {
  const server = await serve();
  const browser = await launch();
  try {
    await browser.send('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(join(ROOT, 'trailer/inject.js'), 'utf8') });
    await browser.goto(server.url + '/');
    await browser.eval(`(async () => {
      while (!window.cc) await new Promise((d) => setTimeout(d, 100));
      const style = document.createElement('style');
      style.textContent = 'body.clean #hud { visibility: hidden !important; } #help { display: none !important; } #loading { display: none !important; }';
      document.head.appendChild(style);
      window.director = await import('/trailer/shots.js');
    })()`);
    const ids = only.length ? only : await browser.eval('Object.keys(director.SHOTS)');
    for (const id of ids) {
      const dir = join(CACHE, 'game', id);
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      const started = Date.now();
      const { frames } = await browser.eval(`director.load(${JSON.stringify(id)})`);
      for (let i = 0; i < frames; i++) {
        await browser.eval(`director.step(${i})`);
        if (i % every === 0) writeFileSync(join(dir, `${String(i).padStart(5, '0')}.jpg`), await browser.screenshot());
      }
      writeFileSync(join(dir, 'sounds.json'), JSON.stringify(await browser.eval('director.sounds()')));
      console.log(`${id}: ${frames} frames in ${((Date.now() - started) / 1000).toFixed(0)}s`);
      if (browser.errors.length) console.log(browser.errors.splice(0).join('\n').slice(0, 2000));
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

if (import.meta.filename === process.argv[1]) {
  const args = process.argv.slice(2);
  const every = Number(args.find((a) => a.startsWith('--every='))?.slice(8) ?? 1);
  await capture(args.filter((a) => !a.startsWith('--')), every);
}
