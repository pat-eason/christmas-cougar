/** Photographs the running game for the manual and the README. Into docs/media/. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from '../../trailer/lib/browser.mjs';
import { ROOT, serve } from '../../trailer/lib/server.mjs';

const OUT = join(ROOT, 'docs/media');
mkdirSync(OUT, { recursive: true });
const server = await serve();
const browser = await launch({ width: 1600, height: 900 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const snap = async (name) => {
  const { data } = await browser.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
  writeFileSync(join(OUT, `${name}.jpg`), Buffer.from(data, 'base64'));
};
const key = async (code, ms = 450) => {
  await browser.eval(`for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: '${code}', bubbles: true }))`);
  await wait(ms);
};
const ready = async () => {
  for (let i = 0; i < 100 && !(await browser.eval(`!!document.querySelector('.menu.title') && !window.cc.loading.active`)); i++) await wait(100);
  await wait(500);
};
try {
  await browser.goto(server.url);
  await ready();
  await browser.eval(`(() => { const k = Object.keys(localStorage)[0] ?? 'christmas-cougar'; const s = window.cc.save; s.storySeen = true; s.settings.resolution = '1080'; s.settings.screen = '16:9'; localStorage.setItem(k, JSON.stringify(s)); })()`);
  await browser.goto(server.url);
  await ready();
  // Hold the blinking prompt lit.
  await browser.eval(`document.head.insertAdjacentHTML('beforeend', '<style>.press-start{animation:none!important}</style>')`);
  await snap('title');
  await key('Enter', 1200);
  await snap('home');
  await key('Enter', 600);
  await key('Enter', 1500);
  await snap('pick-kid');
  await key('ArrowRight', 1100);
  await snap('pick-cougar');
  await key('Enter', 1400);
  await key('ArrowRight', 900);
  await snap('setup');
  for (let i = 0; i < 3; i++) await key('Escape', 350);
  await key('ArrowDown', 120);
  await key('Enter', 1300);
  await snap('customize');
  await key('Escape', 400);
  await key('ArrowUp', 120);
  await key('Enter', 400);
  await key('ArrowDown', 120);
  await key('Enter', 1000);
  await snap('network');
  await browser.eval(`cc.save.practice.map = 0; cc.save.practice.teammates = 3; cc.startMatch('kid')`);
  for (let i = 0; i < 90 && !(await browser.eval('cc.loading.waiting')); i++) await wait(100);
  await wait(500);
  await snap('briefing');
  if (browser.errors.length) console.log([...new Set(browser.errors)].join('\n').slice(0, 1500));
} finally {
  await browser.close();
  await server.close();
}
