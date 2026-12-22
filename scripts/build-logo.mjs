/**
 * Packs the rendered logo for the title screen: the lettering, and a strip of
 * the cougar's idle. Both get the ink edge the rest of the interface has.
 *
 *     node trailer/cg.mjs bake mark && node trailer/cg.mjs render markWords markCat
 *     node scripts/build-logo.mjs
 */
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from '../trailer/lib/browser.mjs';
import { CACHE, ROOT, serve } from '../trailer/lib/server.mjs';

const SCALE = 1280 / 1800;
const frames = readdirSync(join(CACHE, 'cg_out/markCat')).filter((f) => f.endsWith('.png')).sort();
const server = await serve();
const browser = await launch();
try {
  await browser.goto(server.url + '/trailer/cg/blank.html');
  const packed = JSON.parse(await browser.eval(`(async () => {
    const frames = ${JSON.stringify(frames)}, S = ${SCALE};
    const load = async (path) => createImageBitmap(await (await fetch('/trailer/cache/cg_out/' + path)).blob());
    const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
    /** Shrinks a picture and rings it with ink. */
    const ink = (image, r) => {
      const w = Math.round(image.width * S), h = Math.round(image.height * S);
      const small = canvas(w, h), g = small.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(image, 0, 0, w, h);
      const shape = canvas(w, h), s = shape.getContext('2d');
      s.drawImage(small, 0, 0);
      s.globalCompositeOperation = 'source-in';
      s.fillStyle = '#14103a';
      s.fillRect(0, 0, w, h);
      const out = canvas(w, h), o = out.getContext('2d');
      for (let i = 0; i < 32; i++) o.drawImage(shape, Math.cos(i / 32 * Math.PI * 2) * r, Math.sin(i / 32 * Math.PI * 2) * r);
      o.drawImage(small, 0, 0);
      return out;
    };
    const bounds = (c, box) => {
      const { data, width, height } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] > 8) {
        box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1);
      }
      return box;
    };
    const url = async (c, q) => new Promise((done) => c.toBlob((b) => { const r = new FileReader(); r.onload = () => done(r.result.split(',')[1]); r.readAsDataURL(b); }, 'image/webp', q));
    const words = ink(await load('markWords/00000.png'), 4);
    const cats = [];
    for (const f of frames) cats.push(ink(await load('markCat/' + f), 2));
    const far = () => [1e9, 1e9, 0, 0];
    const cb = cats.reduce((b, c) => bounds(c, b), far());
    const wb = bounds(words, [...cb]);
    const crop = (list, b) => {
      const w = b[2] - b[0], h = b[3] - b[1], out = canvas(w * list.length, h), g = out.getContext('2d');
      list.forEach((c, i) => g.drawImage(c, b[0], b[1], w, h, i * w, 0, w, h));
      return out;
    };
    const W = wb[2] - wb[0], H = wb[3] - wb[1];
    return JSON.stringify({
      words: await url(crop([words], wb), 0.9), cat: await url(crop(cats, cb), 0.86), W, H, frames: cats.length,
      left: (cb[0] - wb[0]) / W * 100, top: (cb[1] - wb[1]) / H * 100, width: (cb[2] - cb[0]) / W * 100, height: (cb[3] - cb[1]) / H * 100,
    });
  })()`));
  for (const name of ['words', 'cat']) {
    const bytes = Buffer.from(packed[name], 'base64');
    writeFileSync(join(ROOT, `src/ui/kit/logo-${name}.webp`), bytes);
    console.log(name, Math.round(bytes.length / 1024), 'kB');
    delete packed[name];
  }
  console.log(JSON.stringify(packed));
} finally {
  await browser.close();
  await server.close();
}
