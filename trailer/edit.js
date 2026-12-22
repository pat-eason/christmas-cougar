/**
 * The cut list. Times are output frames at 60 fps; the score runs in 3/4 at
 * 144 BPM, so a beat is 25 frames and a bar is 75.
 *
 *   type   'card' (drawn), 'cg' (30 fps renders) or 'game' (60 fps captures)
 *   from   first source frame used
 */
export const FPS = 60;
export const BAR = 75;
export const LENGTH = 3600;

const card = (at, len, id) => ({ type: 'card', id, at, len, from: 0 });
const cg = (at, len, id, from = 0, extra = {}) => ({ type: 'cg', id, at, len, from, ...extra });
const game = (at, len, id, from, extra = {}) => ({ type: 'game', id, at, len, from, ...extra });

export const EDIT = [
  card(0, 150, 'slate'),
  cg(150, 300, 'moonrise', 0, { bars: true, credit: true }),
  card(450, 150, 'santa'),
  cg(600, 225, 'ridge', 0, { bars: true }),
  card(825, 75, 'others'),
  cg(900, 150, 'eyes', 0, { bars: true }),
  cg(1050, 225, 'roar', 6, { bars: true, drop: 90 }),
  game(1275, 68, 'dive', 0),
  game(1343, 36, 'intro', 2),
  game(1379, 46, 'intro', 180),
  card(1425, 75, 'hide'),
  game(1500, 75, 'creep', 105),
  // Two bars each, so there is time to read them before the claws come through.
  card(1575, 150, 'first'),
  game(1725, 75, 'search', 45),
  game(1800, 225, 'hide', 40),
  card(2025, 75, 'sneak'),
  game(2100, 150, 'trap', 20),
  card(2250, 150, 'cougar'),
  game(2400, 75, 'prowl', 40),
  card(2475, 150, 'hunt'),
  game(2625, 50, 'focus', 80),
  game(2675, 150, 'chase', 0),
  // A punch-in on the scuffle reads as a second camera.
  game(2825, 50, 'chase', 150, { zoom: 1.3, focus: [0.42, 0.52] }),
  card(2875, 50, 'maps'),
  game(2925, 38, 'stampede', 108, { flash: true }),
  game(2963, 37, 'crawl', 20, { flash: true }),
  game(3000, 50, 'mansion', 60, { flash: true }),
  card(3050, 50, 'play'),
  game(3100, 50, 'escape', 88, { flash: true }),
  cg(3150, 240, 'logo'),
  card(3390, 75, 'soon'),
  card(3465, 60, 'made'),
  cg(3525, 75, 'lick', 22, { bars: true, drop: 70, sign: true }),
];
