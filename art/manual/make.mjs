/** Prints the instruction booklet: node art/manual/make.mjs. Run shots.mjs first if the game has changed. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from '../../trailer/lib/browser.mjs';
import { ROOT, serve } from '../../trailer/lib/server.mjs';

const server = await serve();
const browser = await launch({ width: 800, height: 1100 });
try {
  await browser.goto(`${server.url}/art/manual/manual.html`);
  for (let i = 0; i < 100 && !(await browser.eval('window.done')); i++) await new Promise((r) => setTimeout(r, 100));
  console.log('pages', await browser.eval('window.done'), 'too full:', await browser.eval('window.over'));
  // Streamed, because the whole booklet is too big for one message.
  const { stream } = await browser.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, transferMode: 'ReturnAsStream' });
  const parts = [];
  for (let end = false; !end;) {
    const { data, base64Encoded, eof } = await browser.send('IO.read', { handle: stream, size: 1 << 20 });
    parts.push(Buffer.from(data, base64Encoded ? 'base64' : 'utf8'));
    end = eof;
  }
  writeFileSync(join(ROOT, 'docs/christmas-cougar-manual.pdf'), Buffer.concat(parts));
  if (browser.errors.length) console.log(browser.errors.join('\n').slice(0, 1500));
} finally {
  await browser.close();
  await server.close();
}
