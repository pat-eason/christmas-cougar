/**
 * The gameplay shots. Each one stages a real match, then plays it through the
 * game's own simulation, renderer and HUD by feeding input to the players.
 * Loaded into the running game by make.mjs.
 */
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const NORTH = 0;
const WEST = Math.PI / 2;
const SOUTH = Math.PI;
const EAST = -Math.PI / 2;
const turn = (from, to, k) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
const FRESH = { moveX: 0, moveY: 0, sprint: false, run: false, sneak: false, interact: false, primary: false, use: false, cycle: 0, focus: false, holdBreath: false };

let cc, game, events, frame, shot;

/** Puts someone somewhere. */
function place(a, floor, x, z, yaw = a.yaw) {
  Object.assign(a, { floor, x, z, y: floor * 3, yaw, speed: 0, busy: null });
}

/** Steers a scripted character towards a point; true once there. */
function walk(a, cmd, x, z, opts = {}) {
  const d = Math.hypot(x - a.x, z - a.z);
  if (d < 0.25) return true;
  cmd.yaw = yawTo(x - a.x, z - a.z);
  cmd.moveY = 1;
  Object.assign(cmd, opts);
  return false;
}

/** Follows a list of points, one after another. */
function route(points) {
  let i = 0;
  return (a, cmd, opts) => {
    if (i >= points.length) return true;
    if (walk(a, cmd, points[i][0], points[i][1], opts)) i++;
    return i >= points.length;
  };
}

/** Eases the player's camera towards a heading. */
function look(yaw, pitch = 0, k = 0.08) {
  cc.input.yaw = turn(cc.input.yaw, yaw, k);
  cc.input.pitch += (pitch - cc.input.pitch) * k;
}

const lights = (w, on, off = []) => {
  for (const i of on) w.lights[i] = true;
  for (const i of off) w.lights[i] = false;
};
const openDoor = (w, ...ids) => ids.forEach((i) => Object.assign(w.doors[i], { open: true, swing: 1, locked: false }));
const shutDoor = (w, ...ids) => ids.forEach((i) => Object.assign(w.doors[i], { open: false, swing: 0 }));

export const SHOTS = {
  /* The game's own opening: down the chimney, and nearly stuck in it... */
  dive: {
    side: 'kid', map: 0, teammates: 3, frames: 80, warm: 90, intro: true, hud: false,
    setup: ({ m }) => { m.introT = 4.4; },
  },
  /* ...then the covers fly off and everyone is out of bed. Starts just as they grab the quilt. */
  intro: {
    side: 'kid', map: 0, teammates: 3, frames: 240, warm: 60, intro: true, hud: false,
    setup: ({ m }) => { m.introT = 7.97; },
  },

  /* First person, creeping down the hall and easing a door open. */
  creep: {
    side: 'kid', map: 0, teammates: 0, frames: 250, hud: true, warm: 20,
    setup({ w }) {
      place(w.kids[0], 1, 14.6, 16.5, WEST);
      place(w.cougar, 0, 21, 8);
      cc.input.yaw = WEST;
      cc.input.pitch = -0.04;
      shutDoor(w, 8);
      lights(w, [7], [5]);
    },
    tick({ me, w }, i) {
      const kid = w.kids[0];
      me.sneak = true;
      if (i < 250 && kid.x > 12.15 && !w.doors[8].open) me.moveY = 0.75;
      else if (!w.doors[8].open && !this.tried) { me.interact = true; this.tried = i; }
      if (this.tried && i > this.tried + 50 && kid.x > 10.3) me.moveY = 0.55;
      look(WEST + (i > 150 ? Math.sin((i - 150) / 45) * 0.28 : 0), -0.04);
    },
  },

  /* Rummaging by moonlight, and finding the key. */
  search: {
    side: 'kid', map: 0, teammates: 0, frames: 190, hud: true, warm: 10,
    setup({ w }) {
      place(w.kids[0], 2, 7.8, 6.55, NORTH);
      place(w.cougar, 0, 21, 8);
      cc.input.yaw = 0.12;
      cc.input.pitch = -0.5;
      lights(w, [13]);
      for (const [spot, items] of w.loot) if (items.some((t) => t.type === 'key')) w.loot.delete(spot);
      w.loot.set(56, [{ type: 'key' }]);
    },
    tick({ me }, i) {
      if (i === 24) me.interact = true;
      look(i < 140 ? 0 : 0.5, i < 140 ? -0.56 : -0.2, 0.05);
    },
  },

  /* Under the bed while the cougar pads in, stops, and has a long sniff. */
  hide: {
    side: 'kid', map: 0, teammates: 0, frames: 370, hud: true, warm: 30,
    setup({ w }) {
      place(w.kids[0], 2, 9.0, 10.15, SOUTH);
      place(w.cougar, 2, 11.9, 7.5, WEST);
      cc.input.yaw = SOUTH;
      openDoor(w, 15);
      lights(w, [12], [13]);
      this.path = route([[10.4, 7.6], [8.9, 8.2], [8.6, 9.3]]);
      this.away = route([[7.7, 8.4], [7.4, 6.8]]);
    },
    warmTick({ me }, i) { if (i === 2) me.use = true; },
    tick({ me, w, cat }, i) {
      // Climbing in turns the eyes back the way you came: north, into the room.
      cc.input.pitch = 0.1;
      cc.input.yaw = NORTH + Math.sin(i / 70) * 0.09;
      me.holdBreath = i > 150 && i < 330;
      if (i < 190) this.path(w.cougar, cat, { sneak: true });
      else if (i < 290) { cat.yaw = SOUTH; cat.focus = i > 215; }
      else this.away(w.cougar, cat, { sneak: true });
    },
  },

  /* A marble slick does its work. */
  trap: {
    side: 'kid', map: 0, teammates: 0, frames: 200, hud: false, warm: 20,
    setup({ w }) {
      place(w.kids[0], 1, 14.1, 15.7, NORTH);
      place(w.cougar, 1, 14.0, 7.4, SOUTH);
      cc.input.yaw = NORTH;
      cc.input.pitch = -0.2;
      lights(w, [5]);
      w.traps.push({ kind: 'marbles', floor: 1, x: 14.0, z: 13.0, owner: 0, timer: 0, spent: false, noiseT: 0 });
    },
    tick({ me, cat, w }, i) {
      if (i > 8 && w.cougar.state === 'ready' && i < 90) Object.assign(cat, { yaw: SOUTH, moveY: 1, sprint: true });
      if (i > 120) me.moveY = -0.3;
      look(NORTH, -0.17);
    },
  },

  /* The cougar prowling the living room. */
  prowl: {
    side: 'cougar', map: 0, prey: 2, frames: 230, hud: true, warm: 40,
    setup({ w }) {
      place(w.cougar, 1, 10.5, 11.6, SOUTH);
      place(w.kids[0], 0, 8, 17);
      place(w.kids[1], 2, 20, 15);
      cc.input.yaw = SOUTH - 0.5;
      openDoor(w, 14);
      lights(w, [7]);
      this.path = route([[10.5, 12.6], [10.4, 17.2], [8.4, 17.6], [7.5, 16.6]]);
    },
    tick({ me, w }, i) {
      const c = w.cougar;
      const cmd = {};
      this.path(c, cmd, {});
      if (cmd.moveY) {
        const heading = turn(c.yaw, cmd.yaw, 0.12);
        Object.assign(me, { moveY: i < 150 ? 1 : 0.55, sneak: i > 150, yawOverride: heading });
      }
      look(SOUTH + Math.sin(i / 80) * 0.55, -0.18, 0.04);
    },
  },

  /* Sense: hold still and the night gives the children away. */
  focus: {
    side: 'cougar', map: 0, prey: 2, frames: 170, hud: true, warm: 420,
    setup({ w }) {
      place(w.cougar, 1, 14.0, 17.4, NORTH);
      place(w.kids[0], 1, 14.6, 6.4, SOUTH);
      place(w.kids[1], 2, 14, 9, SOUTH);
      cc.input.yaw = NORTH;
      lights(w, [], [5]);
      openDoor(w, 10);
      this.trail = route([[14.4, 8], [13.6, 10], [14.4, 12], [13.7, 14], [14.4, 15.4], [13.6, 13], [14.3, 11], [13.7, 9], [14.2, 7], [14.2, 6]]);
      this.above = route([[14, 17], [14, 6], [14, 16], [14, 7]]);
    },
    warmTick({ kids, w }) {
      this.trail(w.kids[0], kids[0], { run: true });
      this.above(w.kids[1], kids[1], { run: true });
    },
    tick({ me, kids, w }, i) {
      me.focus = true;
      this.above(w.kids[1], kids[1], { sprint: true });
      this.trail(w.kids[0], kids[0], { run: true });
      look(NORTH + Math.sin(i / 55) * 0.3, -0.28, 0.05);
    },
  },

  /* Sprint, pounce, and the dust cloud. */
  chase: {
    side: 'cougar', map: 0, prey: 1, frames: 330, hud: true, warm: 2,
    setup({ w }) {
      place(w.cougar, 1, 14.0, 18.1, NORTH);
      place(w.kids[0], 1, 14.0, 13.6, NORTH);
      cc.input.yaw = NORTH;
      cc.input.pitch = -0.2;
      lights(w, [5]);
      w.cougar.cooldown = 0;
    },
    tick({ me, kids, w }) {
      const c = w.cougar;
      const kid = w.kids[0];
      if (kid.status !== 'active') return;
      Object.assign(kids[0], { yaw: NORTH, moveY: 1, run: true });
      me.moveY = 1;
      me.sprint = true;
      const d = Math.hypot(kid.x - c.x, kid.z - c.z);
      if (d < 3.1 && c.state === 'ready' && !this.leapt) { me.primary = true; this.leapt = true; }
      look(NORTH, -0.2);
    },
  },

  /* Four kids running for it, and one looks back. */
  stampede: {
    side: 'kid', map: 0, teammates: 3, frames: 190, hud: false, warm: 2,
    setup({ w }) {
      place(w.kids[0], 1, 14.0, 16.4, NORTH);
      place(w.kids[1], 1, 13.1, 14.4, NORTH);
      place(w.kids[2], 1, 15.0, 13.6, NORTH);
      place(w.kids[3], 1, 14.2, 12.6, NORTH);
      place(w.cougar, 1, 14.0, 18.6, NORTH);
      cc.input.yaw = NORTH;
      lights(w, [5]);
    },
    tick({ me, kids, cat, w }, i) {
      for (const k of [1, 2, 3]) Object.assign(kids[k], { yaw: NORTH, moveY: w.kids[k].z > 6 ? 1 : 0, run: true });
      const back = i > 70;
      if (i > 55 && w.cougar.state === 'ready') Object.assign(cat, { yaw: yawTo(14 - w.cougar.x, 5 - w.cougar.z), moveY: 1, sprint: i < 150 });
      me.moveY = back ? -1 : 1;
      me.run = true;
      look(back ? SOUTH : NORTH, -0.05, 0.14);
    },
  },

  /* Unlock the front door and run out into the snow. */
  escape: {
    side: 'kid', map: 0, teammates: 1, frames: 400, hud: true, warm: 5,
    setup({ w }) {
      Object.assign(w.kids[0], { shoesOn: true, shoesFound: true, hasKey: true });
      place(w.kids[0], 1, 13.5, 17.9, SOUTH);
      place(w.kids[1], 1, 13.2, 12, SOUTH);
      place(w.cougar, 2, 8, 8);
      cc.input.yaw = SOUTH;
      lights(w, [5]);
    },
    tick({ me, w }, i) {
      if (i === 8) me.interact = true;
      const exit = w.doors[6];
      if (!exit.open && !w.kids[0].busy && i > 40 && i % 30 === 0) me.interact = true;
      if (exit.swing > 0.7) { me.moveY = 1; me.run = true; }
      look(SOUTH, -0.03);
    },
  },

  /* Squeezing through a gap between flats. */
  crawl: {
    side: 'kid', map: 1, teammates: 0, frames: 170, hud: true, warm: 15,
    setup({ w }) {
      place(w.kids[0], 1, 16.25, 7.5, EAST);
      place(w.cougar, 3, 19, 11);
      cc.input.yaw = EAST;
      cc.input.pitch = -0.1;
      lights(w, [9]);
    },
    tick({ me }, i) {
      me.moveY = 0.8;
      me.sneak = true;
      look(EAST + (i > 110 ? 0.5 : 0), -0.08, 0.05);
    },
  },

  /* The roof of the apartment block, where it all starts. */
  roof: {
    side: 'cougar', map: 1, prey: 2, frames: 170, hud: false, warm: 30,
    setup({ w }) {
      place(w.cougar, 3, 12, 16.4, EAST);
      cc.input.yaw = EAST;
    },
    tick({ me, w }, i) {
      Object.assign(me, { moveY: 1, sprint: i > 40, yawOverride: EAST });
      look(EAST + 0.55 - i / 260, -0.14, 0.04);
    },
  },

  /* Loose in the mansion. */
  mansion: {
    side: 'cougar', map: 2, prey: 2, frames: 170, hud: false, warm: 25,
    setup({ w }) {
      place(w.cougar, 0, 14.6, 21.2, WEST);
      cc.input.yaw = WEST;
      cc.input.pitch = -0.15;
      lights(w, [1]);
    },
    tick({ me, w }, i) {
      const c = w.cougar;
      const cmd = {};
      if (!walk(c, cmd, 7.2, 21.4)) Object.assign(me, { moveY: 1, sprint: i > 30 && c.x > 9, yawOverride: cmd.yaw });
      look(WEST - 0.35 + i / 420, -0.16, 0.05);
    },
  },
};

export async function load(id) {
  cc = window.cc;
  shot = { ...SHOTS[id] };
  while (cc.loading.active) await sleep(50);
  window.__clock.virtualTimers(false);
  window.__clock.seed(1000 + Object.keys(SHOTS).indexOf(id) * 77);
  document.body.classList.toggle('clean', !shot.hud);
  cc.save.practice = { map: shot.map, teammates: shot.teammates ?? 0, prey: shot.prey ?? 1, opponent: true, headstart: 10 };
  cc.loading.holds = false;
  cc.startMatch(shot.side);
  while (cc.loading.active) await sleep(50);
  const m = cc.match;
  const w = m.world;
  if (!shot.intro) {
    m.intro?.dispose();
    m.intro = null;
    w.headstart = 0.01;
    // The game turns the HUD on as its intro ends, which we have skipped.
    document.querySelector('#hud').classList.remove('hidden');
  }
  events = [];
  frame = -1;
  game = { m, w, me: {}, cat: {}, kids: w.kids.map(() => ({})) };

  // Scripted input in place of the keyboard and the bots.
  const command = (bag, a) => ({ ...FRESH, yaw: a.yaw, pitch: 0, ...bag });
  if (m.cougarBot) m.cougarBot.update = () => command(game.cat, w.cougar);
  for (const [id_, bot] of m.kidBots) bot.update = () => command(game.kids[id_], w.kids[id_]);
  cc.input.command = () => {
    const a = m.local.side === 'kid' ? w.kids[0] : w.cougar;
    return { ...FRESH, yaw: game.me.yawOverride ?? cc.input.yaw, pitch: cc.input.pitch, ...game.me };
  };
  cc.input.look = () => {};

  // Note every sound the game makes, so the edit can play it on cue.
  const onNoise = m.view.onNoise.bind(m.view);
  m.view.onNoise = (noise) => {
    const cam = m.view.camera.position;
    const d = Math.hypot(noise.x - cam.x, noise.z - cam.z);
    const floors = Math.abs(noise.floor - Math.max(0, Math.round((cam.y - 1.3) / 3)));
    const volume = Math.max(0, 1 - d / (noise.loudness * 1.6 + 3)) * 0.45 ** floors;
    if (frame >= 0 && volume > 0.02) events.push({ frame, kind: noise.kind, volume });
    onNoise(noise);
  };
  const startMaul = m.view.startMaul.bind(m.view);
  m.view.startMaul = (kid) => {
    if (frame >= 0) events.push({ frame, kind: 'maul', volume: 1 });
    startMaul(kid);
  };

  window.__clock.virtualTimers(true);
  shot.setup?.(game);
  for (let i = 0; i < (shot.warm ?? 0); i++) {
    reset();
    shot.warmTick?.(game, i);
    window.__clock.frame();
  }
  // Start on a clean screen: no stale notices from the setup.
  document.querySelector('#feed')?.replaceChildren();
  return { frames: shot.frames };
}

function reset() {
  for (const bag of [game.me, game.cat, ...game.kids]) for (const key of Object.keys(bag)) delete bag[key];
}

export function step(i) {
  frame = i;
  reset();
  shot.tick?.(game, i);
  window.__clock.frame();
}

export const sounds = () => events;
