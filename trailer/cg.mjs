/** Bakes the posed models out of the game, then renders the CG shots in Blender. */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './lib/browser.mjs';
import { CACHE, ROOT, serve } from './lib/server.mjs';

/** `only` names the sequences to redo; all of them by default. */
export async function bake(only = []) {
  const server = await serve();
  const browser = await launch();
  try {
    await browser.send('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(join(ROOT, 'trailer/inject.js'), 'utf8') });
    await browser.goto(server.url + '/');
    await browser.eval(`(async () => {
      while (!window.cc) await new Promise((d) => setTimeout(d, 100));
      while (window.cc.loading.active) await new Promise((d) => setTimeout(d, 100));
      window.baker = await import('/trailer/bake.js');
    })()`);
    await browser.eval('baker.textures()');
    for (const name of await browser.eval('Object.keys(baker.SEQUENCES)')) {
      if (only.length && !only.includes(name)) continue;
      console.log(name, JSON.stringify(await browser.eval(`baker.bake('${name}')`)));
    }
    if (browser.errors.length) console.log(browser.errors.join('\n').slice(0, 2000));
  } finally {
    await browser.close();
    await server.close();
  }
}

/** `args` go to render.py after the double dash: shot names, --frames=a,b, --still. */
export function render(args = []) {
  const result = spawnSync('blender', ['-b', '--factory-startup', '-P', join(ROOT, 'trailer/cg/render.py'), '--', CACHE, ...args], {
    stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, encoding: 'utf8',
  });
  const text = result.stdout + result.stderr;
  console.log(text.split('\n').filter((l) => /^CG |Error|Traceback|File "|line \d/.test(l)).slice(-40).join('\n'));
  if (result.status !== 0 || /Traceback/.test(text)) throw new Error('Blender failed');
}

if (import.meta.filename === process.argv[1]) {
  const [step = 'all', ...args] = process.argv.slice(2);
  if (step === 'bake' || step === 'all') await bake(args.filter((a) => !a.startsWith('--')));
  if (step === 'render' || step === 'all') render(args);
}
