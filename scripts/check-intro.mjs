/** Run with node scripts/check-intro.mjs against a fresh browser profile. */
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { launch } from '../trailer/lib/browser.mjs';
import { serve } from '../trailer/lib/server.mjs';

const server = await serve();
const browser = await launch({ width: 800, height: 600 });
const key = (type, code = 'Enter') => browser.send('Input.dispatchKeyEvent', { type, key: code, code });
const waitFor = async (condition) => {
  const until = Date.now() + 20000;
  while (!(await browser.eval(condition))) {
    if (Date.now() > until) throw new Error(`Timed out waiting for ${condition}`);
    await delay(50);
  }
};
const progress = "Number(document.querySelector('#skip').style.getPropertyValue('--p'))";
const menu = "document.querySelector('#menu').innerText";

try {
  await browser.goto(server.url + '/');
  await waitFor('window.cc && !cc.loading.active');
  await key('keyDown');
  await waitFor("document.querySelector('#skip').innerText.includes('Hold to skip')");
  await delay(1200);
  assert.equal(await browser.eval(progress), 0, 'The title press must not start skipping');
  await key('keyUp');

  await key('keyDown', 'Escape');
  await waitFor(progress + ' > 0');
  await key('keyUp', 'Escape');
  await waitFor(progress + ' === 0');

  await key('keyDown');
  await waitFor(progress + ' > 0.25');
  await waitFor('cc.save.storySeen');
  await delay(400);
  assert.match(await browser.eval(menu), /Customize/i);
  await key('keyUp');
  await delay(200);
  assert.match(await browser.eval(menu), /Customize/i);

  await key('keyDown');
  await key('keyUp');
  await waitFor(`${menu}.includes('Network') && !${menu}.includes('Customize')`);
  assert.deepEqual(browser.errors, []);
  console.log('Hold to skip leaves the main menu waiting for a fresh press.');
} finally {
  await browser.close();
  await server.close();
}
