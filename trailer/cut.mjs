/**
 * Composites every frame and encodes the trailer with its soundtrack.
 *   node trailer/cut.mjs                 the whole thing
 *   node trailer/cut.mjs --stills=a,b,c  just those frames, to cache/stills/
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './lib/browser.mjs';
import { CACHE, ROOT, serve } from './lib/server.mjs';

export async function cut(stills) {
  const server = await serve();
  const browser = await launch();
  try {
    await browser.goto(server.url + '/');
    await browser.eval(`(async () => { window.comp = await import('/trailer/comp.js'); await comp.setup(); })()`);
    const draw = async (n) => Buffer.from(await browser.eval(`comp.frame(${n})`), 'base64');
    if (stills) {
      mkdirSync(join(CACHE, 'stills'), { recursive: true });
      for (const n of stills) writeFileSync(join(CACHE, 'stills', `${String(n).padStart(5, '0')}.jpg`), await draw(n));
      return;
    }
    const total = await browser.eval('comp.LENGTH');
    mkdirSync(join(ROOT, 'trailer/out'), { recursive: true });
    const file = join(ROOT, 'trailer/out/christmas-cougar-trailer.mp4');
    const ffmpeg = spawn('ffmpeg', [
      '-loglevel', 'error', '-y',
      '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '60', '-i', 'pipe:0',
      '-i', join(CACHE, 'score.wav'),
      '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '18',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
      '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-t', String(total / 60), file,
    ], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let n = 0; n < total; n++) {
      if (!ffmpeg.stdin.write(await draw(n))) await once(ffmpeg.stdin, 'drain');
      if (n % 600 === 0) console.log(`frame ${n}/${total}`);
    }
    ffmpeg.stdin.end();
    const [code] = await once(ffmpeg, 'close');
    if (code) throw new Error(`ffmpeg failed (${code})`);
    console.log(file);
  } finally {
    if (browser.errors.length) console.log(browser.errors.join('\n').slice(0, 2000));
    await browser.close();
    await server.close();
  }
}

if (import.meta.filename === process.argv[1]) {
  const stills = process.argv.find((a) => a.startsWith('--stills='));
  await cut(stills?.slice(9).split(',').map(Number));
}
