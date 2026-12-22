import './style.css';
import { Audio } from './audio/audio';
import { COUGAR_OPTIONS, KID_OPTIONS, type Swatch } from './cosmetics';
import { Input } from './input/input';
import { MAPS } from './maps';
import { NetMatch } from './net/client';
import { Online, type LoadMessage } from './online';
import { Intro, INTRO_CUES, INTRO_LENGTH } from './render/intro';
import { MatchView, type LocalPlayer } from './render/match-view';
import { Pipeline, RESOLUTIONS, type Grade } from './render/pipeline';
import { shared } from './render/material';
import { Showcase } from './render/showcase';
import { Story, STORY_CUES, STORY_LENGTH } from './render/storybook/story';
import { loadModels } from './render/models';
import { TEXTURE_KEYS, texture } from './render/textures';
import { load, store } from './save';
import { CougarBot, createKidBots, type KidBot } from './sim/bots';
import { DT } from './sim/config';
import { buildMap, type GameMap } from './sim/map';
import { emptyInput, type InputCommand, type Noise, type NoiseKind, type World } from './sim/types';
import { createWorld, step } from './sim/world';
import { Hud } from './ui/hud';
import { briefing } from './ui/briefing';
import { glyph, naughtyList, prompt, swatch, type Control, type Device } from './ui/kit/kit';
import { applyTheme, fontsReady } from './ui/kit/theme';
import { Loading } from './ui/loading';
import { mapGallery, preloadMaps } from './ui/maps';
import { ASPECTS, Stage } from './ui/stage';
import { Menu, type Item } from './ui/menu';
import { PadTest } from './ui/pad-test';

type Side = 'kid' | 'cougar';

interface Match {
  map: GameMap;
  world: World;
  view: MatchView;
  local: LocalPlayer;
  cougarBot: CougarBot | null;
  kidBots: Map<number, KidBot>;
  intro: Intro | null;
  introT: number;
  cue: number;
  /** Kid practice with the cougar switched off. */
  explore: boolean;
  overT: number;
  /** Set for a round with friends, where the server runs the rules. */
  net: NetMatch | null;
}

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const save = load();
const pipeline = new Pipeline(canvas);
const input = new Input(canvas);
const audio = new Audio();
const showcase = new Showcase();
const stage = new Stage(document.querySelector('#screen')!, document.querySelector('#stage')!);
const menu = new Menu(document.querySelector('#menu')!, (kind) => audio.menu(kind), () => input.device);
const loading = new Loading(document.querySelector('#loading')!);
const hud = new Hud(document.querySelector('#hud')!);
const maps = new Map<string, GameMap>();

let match: Match | null = null;
let paused = false;
let clock = 0;
let heartT = 0;
let maulT = -1;
let wardrobe: 'kid' | 'cougar' = 'kid';
let preview: 'kid' | 'cougar' | null = null;
let sideLayout = false;
/** Who is in the spotlight on the way to a practice round, and whether that is settled. */
let chosen: Side | null = null;
let picking = false;
let story: { show: Story; t: number; cue: number; after: () => void } | null = null;

stage.onfit = (ratio, width, height) => pipeline.setScreen(ratio, width, height);
stage.setAspect(save.settings.screen);
pipeline.setResolution(save.settings.resolution);
audio.setVolume(save.settings.volume);
for (const type of ['keydown', 'pointerdown'] as const) window.addEventListener(type, () => audio.unlock());

const cycle = (value: number, step: number, length: number) => (value + step + length) % length;
const persist = () => store(save);

const online = new Online({
  menu,
  looks: () => ({ kid: save.kid, cougar: save.cougar }),
  load: (message) => startOnline(message),
  snapshot: (snap) => match?.net?.receive(snap),
  playing: () => !!match?.net,
  backdrop: (side) => {
    leaveMatch();
    chosen = null;
    preview = side;
    sideLayout = true;
  },
  home: () => playMenu(),
});

/* ------------------------------------------------------------------ menus */

/** Back to the title screen, with a loading screen if a level needs clearing away. */
function toTitle(): void {
  if (match?.net) online.leave();
  if (!match) {
    mainMenu();
    return;
  }
  void loading.run('Back to the rooftops', [
    { stage: 'Sweeping up tinsel', work: () => { menu.hide(); leaveMatch(); } },
    { stage: 'Lining up the usual suspects', work: () => { mainMenu(); renderShowcase(); } },
  ], { minimum: 1600 });
}

/** Whatever was going on, everyone is back in the street. */
function outside(): void {
  online.leave();
  leaveMatch();
  audio.music('menu');
  preview = null;
  chosen = null;
  picking = false;
  sideLayout = true;
}

/** Waits for a button, which is also what lets a browser make any noise. */
function titleScreen(): void {
  outside();
  sideLayout = false;
  const pad = (): Device => input.connected ?? 'keyboard';
  let shown = '';
  menu.show({
    title: 'The Christmas Cougar', layout: 'title', items: [],
    html: '<div class="press-start"></div><p class="press-also"></p>',
    live: (card) => {
      // Browsers only own up to a controller once one of its buttons has been pressed,
      // so the last visit's is offered as well.
      const now = `${pad()}|${input.connected ? '' : save.lastPad ?? ''}`;
      if (now === shown) return;
      shown = now;
      const other = !input.connected && save.lastPad ? ` or ${glyph('confirm', save.lastPad)}` : '';
      card.querySelector('.press-start')!.innerHTML = `Press ${glyph('confirm', pad())}${other} to start`;
      card.querySelector('.press-also')!.textContent = input.connected || save.lastPad ? '' : 'or any button on your controller';
    },
  });
}

function begin(): void {
  audio.unlock();
  audio.menu('start');
  if (input.connected) save.lastPad = input.connected;
  persist();
  if (save.storySeen) mainMenu();
  else watchStory(mainMenu);
}

function mainMenu(focus = 0): void {
  outside();
  menu.show({
    title: 'The Christmas Cougar',
    layout: 'hub',
    items: [
      { type: 'button', label: 'Play', note: 'Hide, seek and maul', inside: 'Practice · Network', select: playMenu },
      { type: 'button', label: 'Customize', note: 'Pyjamas and pelts', inside: 'Kid · Cougar', select: () => openWardrobe() },
      { type: 'button', label: 'Settings', note: 'Picture, sound and controls', inside: 'Options · Test controller · How to play · The story', select: () => settings(() => mainMenu(2)) },
    ],
  }, focus);
}

function playMenu(focus = 0): void {
  outside();
  menu.show({
    title: 'Play', crumbs: ['Home', 'Play'], layout: 'hub', back: () => mainMenu(0),
    items: [
      { type: 'button', label: 'Practice', note: 'On your own, against bots', inside: 'Pick a side · Set up the round', select: () => pickSide() },
      { type: 'button', label: 'Network', note: 'One cougar, up to four kids, a screen each', inside: 'Host a game · Join a game', select: online.open },
    ],
  }, focus);
}

/** Practice: whoever you put in the spotlight is who you play. */
function pickSide(first: Side = save.practice.side ?? 'kid'): void {
  outside();
  picking = true;
  sideLayout = false;
  const sides: Side[] = ['kid', 'cougar'];
  menu.show({
    title: 'Who are you tonight?', crumbs: ['Home', 'Play', 'Practice'], layout: 'pick', back: () => playMenu(0),
    html: `<div class="pick-mark"><div><svg viewBox="0 0 44 50" aria-hidden="true"><path d="M7 3h30q5 0 5 5v19q0 4-4 5l-8 2-8 14-8-14-8-2q-4-1-4-5V8q0-5 5-5Z" fill="var(--gold)" stroke="var(--ink)" stroke-width="3.5" stroke-linejoin="round"/><text x="22" y="27">1P</text></svg></div></div>`,
    items: sides.map((side): Item => ({
      type: 'button', label: side === 'kid' ? 'The kid' : 'The cougar', note: side === 'kid' ? 'Find your shoes. Find the key. Get out.' : 'Listen. Sniff. Pounce.',
      select: () => {
        showcase.cheer();
        if (side === 'cougar') audio.scream(0.7);
        setup(side);
      },
    })),
    focus: (i) => (chosen = sides[i]),
    live: (card) => {
      const { x, y } = showcase.above(chosen ?? 'kid');
      card.querySelector<HTMLElement>('.pick-mark')!.style.transform = `translate(${(x * stage.size.width).toFixed(1)}px, ${(y * stage.size.height).toFixed(1)}px)`;
    },
  }, sides.indexOf(first));
}

function setup(side: Side, focus = 0): void {
  preview = null;
  chosen = side;
  picking = false;
  sideLayout = true;
  const p = save.practice;
  p.side = side;
  const choose = (map: number) => {
    p.map = map;
    setup(side, menu.focused);
  };
  const count: Item = side === 'kid'
    ? { type: 'choice', label: 'Bot teammates', value: () => String(p.teammates), change: (d) => (p.teammates = cycle(p.teammates, d, 4)) }
    : { type: 'choice', label: 'Kids to hunt', value: () => String(p.prey), change: (d) => (p.prey = cycle(p.prey - 1, d, 4) + 1) };
  const items: Item[] = [{ type: 'choice', label: 'Map', value: () => MAPS[p.map].name, change: (d) => choose(cycle(p.map, d, MAPS.length)) }, count];
  if (side === 'kid') items.push({ type: 'choice', label: 'Cougar', value: () => (p.opponent ? 'Hunting you' : 'Off (explore)'), change: () => (p.opponent = !p.opponent) });
  const starts = [60, 30, 10];
  items.push(
    { type: 'choice', label: 'Headstart', value: () => `${p.headstart}s`, change: (d) => (p.headstart = starts[cycle(starts.indexOf(p.headstart), d, starts.length)]) },
    { type: 'button', label: 'Start', select: () => startMatch(side) },
  );
  menu.show({
    title: side === 'kid' ? 'Play as the kid' : 'Play as the cougar',
    crumbs: ['Home', 'Play', 'Practice', side === 'kid' ? 'Kid' : 'Cougar'],
    layout: 'side', items,
    html: mapGallery(p.map),
    pick: (value) => choose(Number(value)),
    back: () => pickSide(side),
  }, focus);
}

const skip = document.querySelector<HTMLElement>('#skip')!;

function holdToSkip(dt: number, openingStory: boolean): boolean {
  const progress = input.skipProgress(dt, openingStory);
  if (skip.dataset.device !== input.device) {
    skip.dataset.device = input.device;
    skip.innerHTML = prompt('confirm', input.device, 'Hold to skip', false, 'busy');
  }
  skip.style.setProperty('--p', progress.toFixed(3));
  skip.classList.remove('hidden');
  return progress >= 1;
}

function clearSkip(): void {
  skip.classList.add('hidden');
  input.resetSkip();
  // The last frame belongs to the cutscene, even when it ends naturally.
  input.endFrame();
}

/** Tells the tale of the Christmas Cougar, then carries on. */
function watchStory(after: () => void): void {
  menu.hide();
  audio.music(null);
  story = { show: new Story(save.kid, save.cougar), t: 0, cue: 0, after };
}

/** Something else is starting: put the book away and say no more about it. */
function endStoryQuietly(): void {
  if (!story) return;
  story.after = () => {};
  endStory();
}

function endStory(): void {
  if (!story) return;
  const { show, after } = story;
  story = null;
  show.dispose();
  audio.hush();
  document.body.classList.remove('cinema');
  document.querySelector('#subtitle')!.textContent = '';
  clearSkip();
  document.querySelector('#fade')!.classList.remove('on');
  save.storySeen = true;
  persist();
  after();
}

function openWardrobe(focus = 0): void {
  preview = wardrobe;
  chosen = null;
  picking = false;
  sideLayout = true;
  const look = (wardrobe === 'kid' ? save.kid : save.cougar) as unknown as Record<string, number>;
  const options = (wardrobe === 'kid' ? KID_OPTIONS : COUGAR_OPTIONS) as Record<string, (string | Swatch)[]>;
  const labels: Record<string, string> = {
    pajamas: 'Pyjamas', pattern: 'Pattern', hair: 'Hair', hairColor: 'Hair colour', skin: 'Skin', hat: 'Hat', fur: 'Fur', eyes: 'Eyes', collar: 'Neckwear', nose: 'Nose',
  };
  const items: Item[] = [{
    type: 'choice', label: 'Character', value: () => (wardrobe === 'kid' ? 'Kid' : 'Cougar'),
    change: () => {
      wardrobe = wardrobe === 'kid' ? 'cougar' : 'kid';
      openWardrobe();
    },
  }];
  for (const [key, list] of Object.entries(options)) {
    items.push({
      type: 'choice', label: labels[key],
      value: () => {
        const v = list[look[key]];
        return typeof v === 'string' ? v : `${swatch(`#${v.color.toString(16).padStart(6, '0')}`)}${v.name}`;
      },
      change: (d) => {
        look[key] = cycle(look[key], d, list.length);
        persist();
      },
    });
  }
  const done = () => mainMenu(1);
  items.push({ type: 'button', label: 'Done', select: done });
  menu.show({ title: 'Customize', crumbs: ['Home', 'Customize'], layout: 'side', items, back: done }, focus);
}

function settings(back: () => void, focus = 0): void {
  const s = save.settings;
  const again = (row: number) => () => settings(back, row);
  const front = !match;
  const apply = () => {
    stage.setAspect(s.screen);
    pipeline.setResolution(s.resolution);
    audio.setVolume(s.volume);
    persist();
  };
  menu.show({
    title: 'Settings',
    crumbs: front ? ['Home', 'Settings'] : undefined,
    layout: sideLayout ? 'side' : 'panel',
    back,
    items: [
      {
        type: 'choice', label: 'Aspect ratio', value: () => ASPECTS.find((a) => a.id === s.screen)?.name ?? ASPECTS[0].name,
        change: (d) => {
          s.screen = ASPECTS[cycle(ASPECTS.findIndex((a) => a.id === s.screen), d, ASPECTS.length)].id;
          apply();
        },
      },
      {
        type: 'choice', label: 'Resolution', value: () => RESOLUTIONS.find((r) => r.id === s.resolution)?.name ?? '448p (classic)',
        change: (d) => {
          s.resolution = RESOLUTIONS[cycle(RESOLUTIONS.findIndex((r) => r.id === s.resolution), d, RESOLUTIONS.length)].id;
          apply();
        },
      },
      { type: 'choice', label: 'Interlace lines', value: () => (s.interlace ? 'On' : 'Off'), change: () => { s.interlace = !s.interlace; apply(); } },
      { type: 'choice', label: 'Look sensitivity', value: () => s.sensitivity.toFixed(1), change: (d) => { s.sensitivity = Math.max(0.4, Math.min(2.4, s.sensitivity + d * 0.2)); apply(); } },
      { type: 'choice', label: 'Invert look', value: () => (s.invertY ? 'On' : 'Off'), change: () => { s.invertY = !s.invertY; apply(); } },
      { type: 'choice', label: 'Volume', value: () => `${Math.round(s.volume * 100)}%`, change: (d) => { s.volume = Math.max(0, Math.min(1, s.volume + d * 0.1)); apply(); } },
      { type: 'button', label: 'Test controller', select: () => testPad(again(6)) },
      { type: 'button', label: 'How to play', select: () => howTo(again(7)) },
      ...(front ? [{ type: 'button', label: 'Watch the story', select: () => watchStory(() => { outside(); settings(back, 8); }) } as Item] : []),
      { type: 'button', label: 'Back', select: back },
    ],
  }, focus);
}

/** A picture of the controller that lights up as it is pressed. */
function testPad(back: () => void): void {
  let leave = back;
  const test = new PadTest(() => input.raw(), () => input.shake(), () => leave());
  const done = () => {
    leave = () => {};
    audio.menu('back');
    back();
  };
  leave = done;
  menu.show({
    title: 'Test controller', layout: sideLayout ? 'side' : 'panel', html: test.html, live: test.tick, ownsPad: true, back,
    items: [
      { type: 'button', label: 'Test the rumble', select: () => { if (!input.shake()) document.querySelector('.pt-now')?.replaceChildren('This browser cannot rumble this controller'); } },
      { type: 'button', label: 'Back', select: back },
    ],
  }, 1);
}

function howTo(back: () => void): void {
  const row = (name: string, control: Control) =>
    `<tr><th>${name}</th><td>${glyph(control, 'keyboard')}</td><td>${glyph(control, 'xbox')}</td><td>${glyph(control, 'playstation')}</td></tr>`;
  menu.show({
    title: 'How to play',
    html: `<p><b>Kids:</b> find your shoes, find the key, get out. Use a switch, lamp or flashlight to search.
      <b>Cougar:</b> hunt them down before they escape.</p>
      <table class="cc-table"><thead><tr><th></th><th>Keys</th><th>Xbox</th><th>PS5</th></tr></thead><tbody>
      ${row('Move', 'move')}${row('Look', 'look')}${row('Sneak', 'sneak')}${row('Run (kid)', 'run')}
      ${row('Sprint (kid)', 'sprint')}${row('Sprint (cougar)', 'dash')}${row('Search, open, maul', 'interact')}
      ${row('Hide (hold), shoes, lift', 'use')}${row('Hold breath', 'breath')}${row('Choose a trap', 'cycle')}
      ${row('Flashlight', 'flashlight')}${row('Set the trap', 'primary')}${row('Pounce', 'pounce')}${row('Sense', 'focus')}${row('Pause', 'pause')}
      </tbody></table>`,
    layout: 'panel',
    back,
    items: [{ type: 'button', label: 'Back', select: back }],
  });
}

function pauseMenu(): void {
  const m = match!;
  paused = true;
  input.releasePointer();
  const items: Item[] = [{ type: 'button', label: 'Resume', select: resume }];
  if (m.net) {
    // Nobody can stop the clock for everyone else.
    items.push(
      { type: 'button', label: 'Settings', select: () => settings(pauseMenu) },
      { type: 'button', label: 'Leave game', select: toTitle },
    );
    sideLayout = false;
    menu.show({ title: 'Menu', subtitle: 'The round carries on without you.', items, back: resume });
    return;
  }
  if (m.world.phase === 'headstart' && !m.explore) {
    items.push({ type: 'button', label: 'Skip the headstart', select: () => { m.world.headstart = 0.01; resume(); } });
  }
  items.push(
    { type: 'button', label: 'Settings', select: () => settings(pauseMenu) },
    { type: 'button', label: 'Restart', select: () => startMatch(m.local.side) },
    { type: 'button', label: 'Main menu', select: toTitle },
  );
  sideLayout = false;
  menu.show({ title: 'Paused', items, back: resume });
}

function resume(): void {
  paused = false;
  menu.hide();
  input.lockPointer();
}

function results(): void {
  const m = match!;
  const w = m.world;
  input.releasePointer();
  const won = (w.winner === 'kids') === (m.local.side === 'kid');
  audio.music(null);
  if (won) audio.jingle();
  audio.say(w.winner === 'kids' ? 'kidsWin' : 'cougarWins');
  sideLayout = false;
  menu.show({
    title: w.winner === 'kids' ? 'The kids got away!' : 'Naughty list cleared',
    subtitle: won ? 'You win. Merry Christmas.' : 'Better be good next year.',
    html: naughtyList(w.kids.map((k) => ({ name: k.name, state: k.status === 'escaped' ? 'escaped' : 'mauled' }))),
    items: m.net ? [
      {
        type: 'button', label: 'Back to the lobby', select: () => {
          leaveMatch();
          audio.music('menu');
          online.showLobby();
        },
      },
      { type: 'button', label: 'Leave game', select: toTitle },
    ] : [
      { type: 'button', label: 'Play again', select: () => startMatch(m.local.side) },
      { type: 'button', label: 'Main menu', select: toTitle },
    ],
  });
}

/* ------------------------------------------------------------------ match */

function mapFor(def: (typeof MAPS)[number]): GameMap {
  const map = maps.get(def.id) ?? buildMap(def);
  maps.set(def.id, map);
  return map;
}

/** The sound of a briefing being typed. */
function brief(...[, side]: [GameMap, Side, number, number, boolean?]): void {
  audio.music(null);
  audio.teletype([{ at: 0.7, letters: 22 }, { at: 1.25, letters: 24 }, { at: 1.8, letters: 24 }, { at: 2.35, letters: side === 'kid' ? 50 : 34 }], 0.022);
}

/** Builds a level behind the loading screen, then reveals it. */
function startMatch(side: 'kid' | 'cougar'): void {
  const p = save.practice;
  const def = MAPS[p.map];
  const explore = side === 'kid' && !p.opponent;
  const kids = side === 'kid' ? 1 + p.teammates : p.prey;
  let world: World;
  let view: MatchView;
  const map = mapFor(def);
  brief(map, side, kids, p.headstart, explore);
  void loading.run(def.name, [
    {
      stage: 'Shovelling the drive',
      work: () => {
        menu.hide();
        leaveMatch();
        persist();
      },
    },
    {
      stage: 'Tucking in the kids',
      work: () => {
        world = createWorld(map, { kids, headstart: explore ? Number.POSITIVE_INFINITY : p.headstart, seed: (Math.random() * 2 ** 32) >>> 0 });
        view = new MatchView(world, { side, id: 0, kidLook: save.kid, cougarLook: save.cougar });
      },
    },
    {
      stage: 'Waking the cougar',
      work: () => {
        const local: LocalPlayer = { side, id: 0, kidLook: save.kid, cougarLook: save.cougar };
        const botIds = world.kids.map((k) => k.id).filter((id) => side === 'cougar' || id !== local.id);
        match = {
          map, world, view, local, explore,
          cougarBot: side === 'kid' && !explore ? new CougarBot(map) : null,
          kidBots: createKidBots(map, botIds),
          intro: explore ? null : new Intro(map, view.scene, view.level, save.cougar, save.kid, side === 'kid' ? 0 : -1, kids),
          introT: 0, cue: 0, overT: 0, net: null,
        };
        // Start facing away from the nearest wall.
        const me = side === 'kid' ? world.kids[0] : world.cougar;
        input.face(side === 'kid' ? (me.x < map.width / 2 ? -Math.PI / 2 : Math.PI / 2) : 0);
        me.yaw = input.yaw;
        paused = false;
        maulT = -1;
        hud.reset();
      },
    },
    {
      // Draw the first frame now, so shaders compile out of sight.
      stage: 'Hanging the stockings',
      work: () => {
        const m = match!;
        view.update(0, input.yaw, input.pitch);
        if (m.intro) view.clearStage();
        const scene = m.intro ? m.intro.update(0) : view.scene;
        pipeline.render(scene, m.intro ? m.intro.camera : view.camera, clock, { focus: 0, danger: 0, interlace: save.settings.interlace });
        hud.show(!m.intro);
      },
    },
  ], {
    minimum: 5200,
    screen: (stage) => briefing({ map, side, kids, headstart: p.headstart, explore }, stage),
    hold: () => prompt('confirm', input.device, side === 'kid' ? 'Go to bed' : 'Up on the roof', true),
  }).then(() => {
    audio.music('hunt');
    input.lockPointer();
  });
}

function startOnline(load: LoadMessage): void {
  const def = MAPS[load.map];
  const kids = load.kidLooks.length;
  const local: LocalPlayer = {
    side: load.side, id: load.kid, online: true, cougarLook: load.cougarLook, kidLooks: load.kidLooks,
    kidLook: load.side === 'kid' ? load.kidLooks[load.kid] : save.kid,
  };
  let net: NetMatch;
  let view: MatchView;
  const map = mapFor(def);
  brief(map, load.side, kids, load.headstart);
  void loading.run(def.name, [
    {
      stage: 'Shovelling the drive',
      work: () => {
        menu.hide();
        leaveMatch();
      },
    },
    {
      stage: 'Tucking in the kids',
      work: () => {
        net = new NetMatch(map, load.side, load.kid, kids, load.headstart, online.send);
        view = new MatchView(net.world, local);
      },
    },
    {
      stage: 'Waking the cougar',
      work: () => {
        const me = load.side === 'kid' ? load.kid : -1;
        match = {
          map, world: net.world, view, local, explore: false, cougarBot: null, kidBots: new Map(), net,
          intro: load.resumed ? null : new Intro(map, view.scene, view.level, load.cougarLook, local.kidLook, me, kids),
          introT: 0, cue: 0, overT: 0,
        };
        const spawn = load.side === 'kid' ? net.world.kids[load.kid] : net.world.cougar;
        input.face(load.side === 'kid' ? (spawn.x < map.width / 2 ? -Math.PI / 2 : Math.PI / 2) : 0);
        paused = false;
        maulT = -1;
        hud.reset();
      },
    },
    {
      stage: 'Hanging the stockings',
      work: () => {
        const m = match!;
        view.update(0, input.yaw, input.pitch);
        if (m.intro) view.clearStage();
        const scene = m.intro ? m.intro.update(0) : view.scene;
        pipeline.render(scene, m.intro ? m.intro.camera : view.camera, clock, { focus: 0, danger: 0, interlace: save.settings.interlace });
        hud.show(!m.intro);
      },
    },
  ], {
    // Everyone is waiting on the slowest, so nobody is asked to press anything.
    minimum: 5200,
    screen: (stage) => briefing({ map, side: load.side, kids, headstart: load.headstart }, stage),
  }).then(() => {
    audio.music('hunt');
    online.send({ t: 'ready' });
    // Guests did not click to start, so the browser may not give up the mouse yet.
    input.lockPointer();
  });
}

function leaveMatch(): void {
  if (story) endStoryQuietly();
  if (!match) return;
  audio.hush();
  audio.music(null);
  if (match.intro) clearSkip();
  match.intro?.dispose();
  match.view.dispose();
  match = null;
  paused = false;
  input.releasePointer();
  hud.show(false);
  document.querySelector('#subtitle')!.textContent = '';
}

function playNoise(m: Match, noise: Noise): void {
  const cam = m.view.camera;
  const dx = noise.x - cam.position.x;
  const dz = noise.z - cam.position.z;
  const dist = Math.hypot(dx, dz);
  const floors = Math.abs(noise.floor - Math.max(0, Math.round((cam.position.y - 1.3) / 3)));
  const reach = noise.loudness * 1.6 + 3;
  const own = noise.source === (m.local.side === 'kid' ? m.local.id : -1);
  const vol = Math.max(0, 1 - dist / reach) * Math.pow(0.45, floors) * (own ? 0.4 : 1);
  const pan = dist < 0.5 ? 0 : Math.max(-1, Math.min(1, (dx * Math.cos(cam.rotation.y) - dz * Math.sin(cam.rotation.y)) / dist));
  audio.noiseEvent(noise.kind, noise.kind === 'growl' ? 0.8 : vol, pan);
}

/** Which spoken line goes with which news. The text comes from sim/world.ts. */
const ANNOUNCER: [RegExp, string][] = [
  [/on the prowl/, 'prowl'],
  [/found the KEY/, 'key'],
  [/unlocked an exit/, 'unlocked'],
  [/got MAULED/, 'mauled'],
  [/escaped into the night/, 'escaped'],
  [/garage is open/, 'garage'],
  [/^Your shoes!/, 'myShoes'],
  [/^Shoes on!/, 'shoesOn'],
];

function handleEvents(m: Match): void {
  const { world, local } = m;
  for (const event of world.events) {
    if (event.type === 'noise') {
      playNoise(m, event.noise);
      m.view.onNoise(event.noise);
      hud.noise(world, local, event.noise);
    } else if (event.type === 'message') {
      const mine = event.to === 'all' || (local.side === 'cougar' ? event.to === 'cougar' : event.to === 'kids' || event.to === local.id);
      if (mine) {
        hud.message(event.text);
        const line = ANNOUNCER.find(([pattern]) => pattern.test(event.text))?.[1];
        if (line) audio.say(line);
      }
    } else if (event.type === 'maul') {
      m.view.startMaul(world.kids[event.kid]);
      if (local.side === 'cougar' || event.kid === local.id) {
        maulT = 0;
        audio.maul();
        input.rumble(1, 900);
      }
    }
  }
  world.events.length = 0;
}

function tick(m: Match): void {
  const { world, local } = m;
  if (m.net) {
    const idle = paused || menu.open;
    m.net.tick(idle ? { ...emptyInput(input.yaw), pitch: input.pitch } : input.command(local.side));
    // A tab left in the background should not replay minutes of noise.
    if (world.events.length > 60) world.events.splice(0, world.events.length - 60);
    handleEvents(m);
    return;
  }
  const mine = input.command(local.side);
  if (local.side === 'cougar' && world.phase === 'headstart' && mine.interact) world.headstart = 0.01;
  const kidInputs: InputCommand[] = world.kids.map((k) => {
    if (local.side === 'kid' && k.id === local.id) return mine;
    return m.kidBots.get(k.id)!.update(world);
  });
  const cougarInput = local.side === 'cougar' ? mine : m.cougarBot?.update(world) ?? emptyInput();
  step(world, kidInputs, cougarInput);
  handleEvents(m);
}

const COMIC = ['POW!', 'BONK!', 'MRRAOW!', 'JINGLE!', 'OOF!', 'SWIPE!', 'MY SOCKS!', 'THWAP!', 'NOT THE PJs!', 'CHOMP!'];

/** What the props in the opening sound like, borrowed from the game's own effects. */
const INTRO_FOLEY: Record<string, NoiseKind> = {
  snow: 'pounce', thump: 'cougarStep', scratch: 'scratch', pop: 'slip', clonk: 'vent', rustle: 'search',
};

function runMatch(dt: number, steps: number): void {
  const m = match!;
  const grade: Grade = { focus: 0, danger: 0, interlace: save.settings.interlace };

  if (m.intro) {
    const before = m.introT;
    // With friends, the curtain goes up when everyone has loaded.
    if (!m.net || m.net.started) m.introT += dt;
    if (m.introT > 0 && holdToSkip(dt, false)) m.introT = INTRO_LENGTH;
    while (m.cue < INTRO_CUES.length && INTRO_CUES[m.cue].at <= m.introT && m.introT < INTRO_LENGTH) {
      const cue = INTRO_CUES[m.cue++];
      document.querySelector('#subtitle')!.textContent = cue.text;
      if (cue.sound === 'scream') audio.scream();
      if (cue.voice) audio.say(cue.voice);
      if (cue.sound === 'thud') audio.noiseEvent('cougarStep', 1, 0);
      if (cue.sound === 'gasp') audio.noiseEvent('gasp', 0.8, 0);
      const prop = cue.sound && INTRO_FOLEY[cue.sound];
      if (prop) audio.noiseEvent(prop, 0.7, 0);
      if (cue.sound === 'thud') input.rumble(0.8, 350);
    }
    if (m.introT < INTRO_LENGTH) {
      m.view.level.update(m.world, before);
      m.view.clearStage();
      const scene = m.intro.update(m.introT);
      hud.show(false);
      document.body.classList.add('cinema');
      pipeline.render(scene, m.intro.camera, clock, grade);
      input.endFrame();
      return;
    }
    clearSkip();
    m.intro.dispose();
    m.intro = null;
    hud.show(true);
  }
  document.querySelector('#subtitle')!.textContent = '';

  if (input.pauseRequested() && !paused && m.world.phase !== 'over') pauseMenu();
  else if (menu.open) for (const a of input.menuActions(dt, menu.ownsPad)) menu.act(a);

  // The menu may have restarted or left the match.
  if (match !== m) return;

  if (!paused) {
    input.look(dt, save.settings);
    for (let i = 0; i < steps; i++) tick(m);
    if (steps && menu.open) input.endFrame();
  } else {
    if (m.net) for (let i = 0; i < steps; i++) tick(m);
    input.endFrame();
  }
  const frozen = paused && !m.net;

  const view = m.view;
  view.update(frozen ? 0 : dt, input.yaw, input.pitch);
  document.body.classList.toggle('cinema', view.cinematic);

  if (maulT >= 0 && !frozen) {
    const before = maulT;
    maulT += dt;
    if (maulT < 4.6 && Math.floor(maulT / 0.42) !== Math.floor(before / 0.42)) {
      hud.comic(COMIC[Math.floor(Math.random() * COMIC.length)]);
      input.rumble(0.6, 120);
    }
    if (maulT > 6) maulT = -1;
  }

  const world = m.world;
  if (m.local.side === 'kid') {
    const kid = world.kids[m.local.id];
    const c = world.cougar;
    const near = c.floor === kid.floor ? Math.hypot(c.x - kid.x, c.z - kid.z) : Infinity;
    if (!paused && world.phase === 'hunt' && (kid.status === 'active' || kid.status === 'hidden') && near < 9) {
      grade.danger = (1 - near / 9) * (0.45 + 0.25 * Math.sin(clock * 6));
      heartT -= dt;
      if (heartT <= 0) {
        heartT = 0.45 + near * 0.08;
        audio.heartbeat(1 - near / 11);
      }
    }
  } else {
    grade.focus = world.cougar.focus;
  }

  hud.update(world, m.local, input, dt, view.cinematic, m.explore);
  hud.help(input, m.local.side);
  pipeline.render(view.scene, view.camera, clock, grade);

  // Online the round can end while you are in the menu; the results replace it.
  if (world.phase === 'over' && (!menu.open || (m.net && paused))) {
    m.overT += dt;
    if (m.overT > 1.5) {
      paused = false;
      results();
    }
  }
}

function runMenu(dt: number): void {
  if (menu.waiting) {
    input.menuActions(dt);
    if (input.anyPressed()) begin();
  } else for (const a of input.menuActions(dt, menu.ownsPad)) menu.act(a);
  input.endFrame();
  if (match || story) return;
  document.body.classList.remove('cinema');
  renderShowcase();
}

function renderShowcase(): void {
  showcase.set(save.kid, save.cougar, preview);
  showcase.update(clock, { side: sideLayout, chosen, picking, title: menu.waiting });
  pipeline.render(showcase.scene, showcase.camera, clock, { focus: 0, danger: 0, interlace: save.settings.interlace });
}

/** The narrator's props. */
const STORY_SOUNDS: Record<string, () => void> = {
  page: () => audio.pageTurn(), pop: () => audio.pop(), rip: () => audio.rip(), scream: () => { audio.scream(); input.rumble(0.9, 700); },
  bells: () => audio.noiseEvent('jingle', 0.8, 0), thud: () => audio.noiseEvent('cougarStep', 1, 0), gasp: () => audio.noiseEvent('gasp', 0.8, 0),
  kick: () => audio.noiseEvent('pounce', 0.7, 0), rustle: () => audio.noiseEvent('search', 0.7, 0), soot: () => audio.noiseEvent('scratch', 0.6, 0), door: () => audio.noiseEvent('door', 0.8, 0),
  maul: () => audio.maul(), hush: () => audio.music(null), menu: () => audio.music('menu'), hunt: () => audio.music('hunt'),
};

function runStory(dt: number): void {
  const s = story!;
  // The curtain waits a moment for the narrator to arrive.
  if (s.t > 0 || audio.ready || s.show.waited(dt)) s.t += dt;
  if (holdToSkip(dt, true)) return endStory();
  while (s.cue < STORY_CUES.length && STORY_CUES[s.cue].at <= s.t) {
    const cue = STORY_CUES[s.cue++];
    if (cue.text !== undefined) document.querySelector('#subtitle')!.textContent = cue.text;
    if (cue.voice) audio.say(cue.voice);
    if (cue.sound) STORY_SOUNDS[cue.sound]?.();
  }
  if (s.t >= STORY_LENGTH) return endStory();
  document.body.classList.add('cinema');
  document.querySelector('#fade')!.classList.toggle('on', s.t > STORY_LENGTH - 0.5);
  s.show.update(s.t);
  pipeline.render(s.show.scene, s.show.camera, clock, { focus: 0, danger: 0, interlace: save.settings.interlace });
  input.endFrame();
}

/* ------------------------------------------------------------------- loop */

const FRAME = 1000 / 60;
let due = performance.now();
let last = due;
let owed = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  // Cap at 60 frames a second, whatever the display's refresh rate.
  if (now < due - 2) return;
  due = Math.max(due + FRAME, now - FRAME);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  clock += dt;
  owed = Math.min(owed + dt, 0.1);
  const steps = Math.max(0, Math.floor((owed + DT * 0.3) / DT));
  owed -= steps * DT;

  input.poll();
  // Nothing moves behind the loading screen.
  if (loading.active) {
    if (loading.waiting && input.anyPressed()) {
      audio.menu('select');
      loading.go();
    }
    input.endFrame();
    return;
  }
  menu.tick(dt);
  if (match) runMatch(dt, steps);
  else if (story) runStory(dt);
  else runMenu(dt);
}

// The menus cover the picture, so a click on the title or a briefing is caught here.
for (const id of ['#menu', '#loading']) document.querySelector(id)!.addEventListener('click', () => (menu.waiting || loading.waiting) && input.press('Mouse0'));
canvas.addEventListener('click', () => {
  if (match && !paused && !menu.open) input.lockPointer();
});
// Leaving pointer lock (Escape) pauses, as players expect.
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && !loading.active && match && !match.intro && !paused && !menu.open && match.world.phase !== 'over') pauseMenu();
});

if (import.meta.env.DEV) {
  // A handle for poking at the running game from the browser console.
  Object.assign(window, { cc: { get match() { return match; }, startMatch, toTitle, loading, save, input } });
}

applyTheme();
void loading.run('The Christmas Cougar', [
  { stage: 'Stringing up the lights', work: fontsReady },
  { stage: 'Unpacking the furniture', work: loadModels },
  { stage: 'Wrapping the textures', work: () => TEXTURE_KEYS.forEach(texture) },
  { stage: 'Waking the cougar', work: () => { titleScreen(); renderShowcase(); preloadMaps(); } },
]);
requestAnimationFrame(frame);
