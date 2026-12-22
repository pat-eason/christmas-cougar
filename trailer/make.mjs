/** Builds the trailer from nothing, or just the stages named. */
import { capture } from './capture.mjs';
import { bake, render } from './cg.mjs';
import { cut } from './cut.mjs';
import { sound } from './sound.mjs';

const stages = { capture: () => capture(), cg: async () => { await bake(); render(); }, sound, cut: () => cut() };
const named = process.argv.slice(2);
for (const name of named.length ? named : Object.keys(stages)) {
  if (!stages[name]) throw new Error(`no stage called ${name}; try ${Object.keys(stages).join(', ')}`);
  console.log(`== ${name}`);
  await stages[name]();
}
