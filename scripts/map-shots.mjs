/**
 * Photographs every map for the menus and the loading screen: the outside, the
 * inside, and each floor from straight above with the ceiling taken off.
 *
 *   node scripts/map-shots.mjs      all of them, into public/maps/
 *
 * Run it again after changing a map or its furniture.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from '../trailer/lib/browser.mjs';
import { ROOT, serve } from '../trailer/lib/server.mjs';

const OUT = join(ROOT, 'public/maps');

/** Runs in the page. Uses the game's own modules, so the pictures are of the real thing. */
const studio = async () => {
  const [{ Pipeline }, { loadModels }, { MAPS }, { buildMap }, { createWorld }, { MatchView }, { Intro }, { shared }, { DEFAULT_KID, DEFAULT_COUGAR }] = await Promise.all([
    import('/src/render/pipeline.ts'), import('/src/render/models.ts'), import('/src/maps/index.ts'), import('/src/sim/map.ts'),
    import('/src/sim/world.ts'), import('/src/render/match-view.ts'), import('/src/render/intro.ts'), import('/src/render/material.ts'), import('/src/cosmetics.ts'),
  ]);
  await loadModels();
  document.body.innerHTML = '<canvas id="shot" style="position:fixed;inset:0;width:100vw;height:100vh"></canvas>';
  const pipeline = new Pipeline(document.querySelector('#shot'));
  pipeline.setResolution('1080');
  const grade = { focus: 0, danger: 0, interlace: false };
  let set = null;
  window.studio = {
    maps: MAPS.map((m) => ({ id: m.id, floors: m.floorNames.length })),
    open(i) {
      const map = buildMap(MAPS[i]);
      const world = createWorld(map, { kids: 1, headstart: 60, seed: 7 });
      world.lights.fill(true);
      world.lamps.fill(true);
      const view = new MatchView(world, { side: 'cougar', id: 0, kidLook: DEFAULT_KID, cougarLook: DEFAULT_COUGAR });
      const intro = new Intro(map, view.scene, view.level, DEFAULT_COUGAR, DEFAULT_KID, -1, 1);
      for (const door of world.doors) if (!['exit', 'garage'].includes(map.doors[world.doors.indexOf(door)].kind)) Object.assign(door, { open: true, swing: 1 });
      view.update(0, 0, 0);
      shared.night.value = 0;
      set = { map, world, view, intro };
      return { width: map.width, depth: map.depth };
    },
    /** `from` and `to` in metres. */
    look(from, to, fov = 50, outside = false) {
      const { view, intro, world } = set;
      const camera = view.camera.clone();
      camera.position.set(...from);
      camera.fov = fov;
      camera.near = 0.1;
      camera.far = 200;
      camera.lookAt(...to);
      camera.updateProjectionMatrix();
      view.level.update(world, 2, from[1]);
      const scene = outside ? intro.exterior : view.scene;
      if (outside) intro.update(0);
      scene.traverse((o) => { if (o.type === 'Bone') { let r = o; while (r.parent && r.parent !== scene) r = r.parent; r.visible = false; } });
      if (outside) shared.fogRange.value.set(30, 120);
      pipeline.render(scene, camera, 3, grade);
    },
    /** One floor from above, to scale: the picture is exactly the map's width and depth. */
    above(floor) {
      const { view, world, map } = set;
      const camera = view.camera.clone();
      // A long lens far away flattens the walls, like a satellite's.
      const high = 90;
      const top = floor * 3 + 2.55;
      camera.up.set(0, 0, -1);
      camera.position.set(map.width / 2, top + high, map.depth / 2);
      camera.lookAt(map.width / 2, 0, map.depth / 2);
      camera.near = high;
      camera.far = high + 2.9;
      camera.fov = 2 * Math.atan(map.depth / 2 / (high + 2.55)) * 57.29578;
      camera.updateProjectionMatrix();
      view.level.update(world, 2, floor * 3 + 1);
      const near = shared.fogRange.value.clone();
      shared.fogRange.value.set(500, 900);
      view.scene.traverse((o) => { if (o.type === 'Bone') { let r = o; while (r.parent && r.parent !== view.scene) r = r.parent; r.visible = false; } });
      pipeline.render(view.scene, camera, 3, grade);
      shared.fogRange.value.copy(near);
    },
  };
};

/** Where the two photographs of each map are taken from: outside, then in. */
const VIEWS = [
  [{ from: [2, 5.5, 44], to: [15, 4.2, 12], fov: 38, outside: true }, { from: [9.3, 4.6, 18.4], to: [8.2, 4.0, 11.5], fov: 68 }],
  [{ from: [-6, 9, 52], to: [18, 6.4, 11], fov: 40, outside: true }, { from: [22, 1.8, 18.4], to: [13, 1.2, 13.4], fov: 68 }],
  [{ from: [0, 6, 58], to: [21, 4, 14], fov: 40, outside: true }, { from: [20, 2.2, 23.4], to: [20, 1.7, 12], fov: 72 }],
];

const server = await serve();
const browser = await launch({ width: 1280, height: 720 });
const size = (width, height) => browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const save = async (name, quality) => {
  const { data } = await browser.send('Page.captureScreenshot', { format: 'webp', quality });
  writeFileSync(join(OUT, `${name}.webp`), Buffer.from(data, 'base64'));
};
try {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  await browser.goto(server.url + '/');
  await browser.eval('new Promise((d) => { const t = setInterval(() => window.cc && !cc.loading.active && (clearInterval(t), d()), 100); })');
  await browser.eval(`(${studio})()`);
  const maps = await browser.eval('studio.maps');
  for (const [i, { id, floors }] of maps.entries()) {
    const { width, depth } = await browser.eval(`studio.open(${i})`);
    for (const [k, v] of VIEWS[i].entries()) {
      await size(...(k ? [1280, 720] : [640, 360]));
      await browser.eval(`dispatchEvent(new Event('resize')); studio.look(${JSON.stringify(v.from)}, ${JSON.stringify(v.to)}, ${v.fov}, ${!!v.outside})`);
      await save(`${id}-${k ? 'in' : 'out'}`, 84);
    }
    await size(width * 24, depth * 24);
    for (let f = 0; f < floors; f++) {
      await browser.eval(`dispatchEvent(new Event('resize')); studio.above(${f})`);
      await save(`${id}-${f}`, 84);
    }
    console.log(id, 'done');
  }
  if (browser.errors.length) console.log(browser.errors.join('\n').slice(0, 1500));
} finally {
  await browser.close();
  await server.close();
}
