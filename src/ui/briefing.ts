/**
 * The loading screen before a round: a grave military briefing, delivered with
 * total conviction, about children who cannot find their shoes.
 */
import { roomAt, type GameMap, type Point } from '../sim/map';
import { MAPS } from '../maps';
import { icon, mascot, TIPS } from './kit/kit';
import { mapPicture } from './maps';
import './briefing.css';

export interface Orders {
  map: GameMap;
  side: 'kid' | 'cougar';
  kids: number;
  headstart: number;
  explore?: boolean;
}

const NUMBERS = ['NO', 'ONE', 'TWO', 'THREE', 'FOUR'];
const count = (n: number, one: string, many = `${one}S`) => `${NUMBERS[n] ?? n} (${n}) ${n === 1 ? one : many}`;

/** One letter at a time. Each fades on the compositor, so it keeps typing while the level builds. */
function typed(text: string, from: number, cls = ''): string {
  return `<div class="bf-line ${cls}" aria-label="${text}">${[...text].map((c, i) => `<i aria-hidden="true" style="animation-delay:${(from + i * 0.022).toFixed(3)}s">${c === ' ' ? '&nbsp;' : c}</i>`).join('')}</div>`;
}

const mark = (x: number, z: number, cls: string, label: string, below = false) =>
  `<g class="bf-mark ${cls}" transform="translate(${x} ${z})"><circle class="bf-ping" r="0.55"/><circle r="0.42"/><text y="${below ? 1.45 : -0.8}">${label}</text></g>`;

/** A floor from above, with a grid, room names and whatever command thinks is important. */
function plan(orders: Orders, floor: number, big: boolean): string {
  const { map, side } = orders;
  const { width, depth, def } = map;
  const index = MAPS.indexOf(def);
  const picture = `<img src="${mapPicture(index, floor)}" alt="">`;
  if (!big) return `<figure class="bf-floor" style="aspect-ratio:${width}/${depth}">${picture}<figcaption>${def.floorNames[floor]}</figcaption></figure>`;

  const lines: string[] = [];
  const refs: string[] = [];
  const step = 5;
  for (let x = step; x < width; x += step) lines.push(`M${x} 0V${depth}`);
  for (let z = step; z < depth; z += step) lines.push(`M0 ${z}H${width}`);
  for (let x = 0; x < width; x += step) refs.push(`<text x="${Math.min(x + step / 2, width - 0.6)}" y="0.95">${String.fromCharCode(65 + x / step)}</text>`);
  for (let z = 0; z < depth; z += step) refs.push(`<text x="0.6" y="${Math.min(z + step / 2, depth - 0.6) + 0.3}">${z / step + 1}</text>`);

  const names = def.rooms.filter((r) => r.floor === floor && !r.outdoor).map((r) => {
    const [x, z, w, d] = [...r.rects].sort((a, b) => b[2] * b[3] - a[2] * a[3])[0];
    // Only where the name fits inside the room.
    return w * d >= 9 && r.name.length * 0.46 < w ? `<text x="${x + w / 2}" y="${z + d / 2 + 0.25}">${r.name}</text>` : '';
  }).join('');

  const marks: string[] = [];
  const here = (p: Point) => p.floor === floor;
  def.kidSpawns.slice(0, orders.kids).forEach((p, i) => {
    if (here(p)) marks.push(mark(p.x, p.z, 'is-kid', side === 'kid' ? (i ? 'ALLY' : 'YOU') : 'TARGET', p.z < 3));
  });
  if (!orders.explore && here(def.cougarSpawn)) marks.push(mark(def.cougarSpawn.x, def.cougarSpawn.z, 'is-cougar', side === 'kid' ? 'CHIMNEY' : 'INSERTION', def.cougarSpawn.z < 3));
  for (const d of map.doors) if (d.floor === floor && (d.kind === 'exit' || d.kind === 'garage')) marks.push(mark(d.cx, d.cz, 'is-exit', 'EXIT', d.cz < 3));

  return `<figure class="bf-sat" style="--aspect:${width / depth};aspect-ratio:${width}/${depth}">${picture}
    <svg viewBox="0 0 ${width} ${depth}" aria-hidden="true"><path class="bf-grid" d="${lines.join('')}"/><g class="bf-refs">${refs.join('')}</g><g class="bf-names">${names}</g>${marks.join('')}</svg>
    <span class="bf-sweep"></span><i class="bf-corner"></i><i class="bf-corner"></i><i class="bf-corner"></i><i class="bf-corner"></i></figure>`;
}

export function briefing(orders: Orders, stage: string): string {
  const { map, side, kids, explore } = orders;
  const { def } = map;
  const kid = side === 'kid';
  const index = MAPS.indexOf(def);
  // The floor most of it starts on.
  const main = kid ? def.kidSpawns[0].floor : def.cougarSpawn.floor;
  const others = def.floorNames.map((_, f) => f).filter((f) => f !== main);
  const start = def.kidSpawns[0];
  const room = def.rooms[roomAt(map, start.floor, start.x, start.z)]?.name ?? 'Bedroom';
  const hides = map.furniture.filter((f) => f.spec.hide).length;
  const exits = map.doors.filter((d) => d.kind === 'exit' || d.kind === 'garage').length;
  const vents = def.vents?.length ?? 0;

  const operation = explore ? 'OPERATION QUIET NIGHT IN' : kid ? 'OPERATION SILENT NIGHT' : 'OPERATION NAUGHTY LIST';
  const orderList = explore ? ['Look around.', 'There is no cougar.', 'Honestly.']
    : kid ? ['Locate footwear.', 'Acquire key.', 'Leave the premises.', 'Avoid being mauled.']
      : [`Locate ${kids === 1 ? 'the naughty child' : 'the naughty children'}.`, `Maul ${kids === 1 ? 'the child' : 'them'}.`, 'Be home for breakfast.'];
  const intel: [string, string][] = [
    kid ? ['Hostiles', explore ? 'NONE. PROBABLY.' : `${count(1, 'COUGAR')}, INBOUND BY CHIMNEY`] : ['Targets', `${count(kids, 'CHILD', 'CHILDREN')}, IN PYJAMAS`],
    ['Friendlies', kid ? (kids > 1 ? `${count(kids - 1, 'SIBLING')}. DO NOT RELY ON THEM.` : 'NONE') : 'SANTA (DENIES INVOLVEMENT)'],
    ['Ways out', kid ? `${exits}, LOCKED` : `${exits}. GUARD THEM.`],
    kid ? ['Hiding places', `${hides}`] : ['Air vents', vents ? `${vents}, COUGAR-SIZED` : 'NONE'],
    ['Threat level', 'FESTIVE'],
  ];
  const tip = TIPS[Math.floor(Math.random() * TIPS.length)];

  return `<div class="cc-root cc-loading bf" role="status" aria-live="polite">
    <img class="bf-photo" src="${mapPicture(index, 'in')}" alt=""><div class="bf-shade"></div>
    <div class="bf-words">
      ${typed(operation, 0.35, 'bf-op')}
      ${typed(`${def.name}. ${kid ? room : 'Rooftop'}.`, 0.9)}
      ${typed('24 December. 23:58 hours.', 1.45)}
      ${typed(kid ? `Agent in the field: you, aged ${7 + (index * 2) % 4} and three quarters.` : 'Asset: cougar, Christmas, one each.', 2.0)}
      <div class="bf-block" style="animation-delay:2.7s"><h2>Objectives</h2><ol>${orderList.map((o) => `<li>${o}</li>`).join('')}</ol></div>
      <div class="bf-block" style="animation-delay:3.2s"><h2>Intelligence</h2><dl>${intel.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></div>
    </div>
    <div class="bf-map"><div class="bf-feed"><span>Reindeer-1 / live overhead</span><span>${def.floorNames[main]}</span></div>
      ${plan(orders, main, true)}<div class="bf-floors">${others.map((f) => plan(orders, f, false)).join('')}</div></div>
    <div class="bf-foot"><span class="bf-cat"><svg viewBox="0 0 100 100" aria-hidden="true">${mascot()}</svg></span>
      <div class="bf-load"><div class="cc-loading__stage">${stage}</div>
        <div class="cc-loading__bar"><div class="cc-loading__paws">${Array.from({ length: 9 }, () => icon('paw')).join('')}</div><div class="cc-meter__track"><div class="cc-meter__fill cc-loading__fill"></div></div></div></div>
      <p class="cc-tag cc-loading__tip"><span class="cc-label">Tip</span><span>${tip}</span></p></div>
  </div>`;
}
