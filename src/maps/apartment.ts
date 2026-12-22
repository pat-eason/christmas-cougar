import { flats as styles } from './flat-styles';
import type { DoorDef, FurnitureDef, MapDef, Point, RoomDef } from '../sim/map';
import { door, furnish, room } from './helpers';

const LOBBY = 0;
const ROOF = 3;

/** One flat: living room by the hall, bedroom beside it, bathroom at the end. */
function flat(floor: number, unit: 'NW' | 'NE' | 'SW' | 'SE'): { rooms: RoomDef[]; doors: DoorDef[]; furniture: FurnitureDef[] } {
  const north = unit[0] === 'N';
  const west = unit[1] === 'W';
  const n = `${floor + 1}${{ NW: 'A', NE: 'B', SW: 'C', SE: 'D' }[unit]}`;
  const id = `${unit}${floor}`;
  const livingX = west ? 11 : 17;
  const bedX = west ? 6 : 23;
  const bathX = west ? 3 : 28;
  const z = north ? 3 : 13;
  // Bedroom and bathroom give up a metre to the stairwell on the west side.
  const bz = !north && west ? 14 : z;
  const bd = west ? 5 : 6;

  const rooms = [
    room(floor, `living${id}`, `${n} living room`, [livingX, z, 6, 6], 'wood', styles[n].walls),
    room(floor, `bed${id}`, `${n} bedroom`, [bedX, bz, 5, bd], styles[n].carpet, styles[n].walls === 'wallpaperBlue' ? 'plaster' : 'wallpaperBlue'),
    room(floor, `bath${id}`, `${n} bathroom`, [bathX, bz, 3, bd], 'tile', 'bathTile'),
  ];
  const doors = [
    door(floor, 'h', west ? 13 : 20, north ? 9 : 13, { lockable: true }),
    door(floor, 'v', west ? 11 : 23, north ? 5 : 16),
    door(floor, 'v', west ? 6 : 28, north ? 4 : 17),
  ];

  // x positions are written for a west flat and mirrored for an east one.
  const mx = (x: number) => (west ? x : 34 - x);
  const mr = (r: number) => (west || r % 2 === 0 ? r : (r + 2) % 4);
  // z positions are written for a north flat and mirrored for a south one.
  const mz = (v: number) => (north ? v : 22 - v);
  const fr = (r: number) => (north || r % 2 === 1 ? r : (r + 2) % 4);
  const place: [Parameters<typeof furnish>[1][number][0], number, number, number][] = [
    ['couch', 16.45, 5.4, 3], ['coffeeTable', 15.1, 5.4, 1], ['counter', 12.1, 3.45, 0], ['fridge', 13.55, 3.45, 0],
    ['table', 15.3, 7.6, 0], ['chair', 14.91, 8.47, 2], ['chair', 15.69, 8.47, 2], ['tv', 11.3, 7.5, 1],
    ['bed', 8, 7.2, 1], ['wardrobe', 10.3, 3.45, 0], ['nightstand', 7.2, 3.4, 0], ['chest', 10.45, 7.2, 3],
    ['bathtub', 3.55, 4.1, 1], ['sink', 3.4, 6.2, 1], ['toilet', 4.6, 7.4, 2],
  ];
  const furniture = furnish(floor, place.map(([kind, x, pz, r]) => [kind, mx(x), mz(pz), fr(mr(r))]));
  return { rooms, doors, furniture };
}

const flats = [
  ...[0, 1, 2].flatMap((f) => (f === 0 ? (['NW', 'NE'] as const) : (['NW', 'NE', 'SW', 'SE'] as const)).map((u) => flat(f, u))),
];

/** Shared areas repeated on each residential floor. */
function common(floor: number) {
  const hallName = floor === 0 ? 'Lobby hall' : `Floor ${floor + 1} hallway`;
  return {
    rooms: [
      room(floor, `stair${floor}`, 'Stairwell', [3, 8, 8, 6], 'concrete', 'brick'),
      room(floor, `hall${floor}`, hallName, [[11, 9, 17, 4], [28, 11, 3, 2]], floor === 0 ? 'marble' : floor === 1 ? 'carpetRed' : 'carpetBlue', 'plaster'),
      room(floor, `elevator${floor}`, 'Elevator', [28, 9, 3, 2], 'checker', 'panel'),
    ],
    doors: [
      door(floor, 'v', 11, 10, { width: 2 }),
      door(floor, 'h', 28, 11, { kind: 'elevator', width: 2 }),
    ],
  };
}

/** Balconies run along both faces of floors 2 and 3; a low rail splits them. */
function balconies(floor: number) {
  const tag = floor;
  return {
    rooms: [
      room(floor, `balNW${tag}`, 'North balcony', [6, 1, 11, 2], 'concrete', 'brick', { outdoor: true }),
      room(floor, `balNE${tag}`, 'North balcony', [17, 1, 11, 2], 'concrete', 'brick', { outdoor: true }),
      room(floor, `balSW${tag}`, 'South balcony', [6, 19, 11, 2], 'concrete', 'brick', { outdoor: true }),
      room(floor, `balSE${tag}`, 'South balcony', [17, 19, 11, 2], 'concrete', 'brick', { outdoor: true }),
    ],
    doors: [
      door(floor, 'h', 14, 3), door(floor, 'h', 8, 3), door(floor, 'h', 19, 3), door(floor, 'h', 25, 3),
      door(floor, 'h', 14, 19), door(floor, 'h', 8, 19), door(floor, 'h', 19, 19), door(floor, 'h', 25, 19),
      door(floor, 'v', 17, 1, { kind: 'vault' }), door(floor, 'v', 17, 19, { kind: 'vault' }),
      door(floor, 'v', 17, 7, { kind: 'crawl' }),
    ],
  };
}

const shared = [common(0), common(1), common(2)];
const outside = [balconies(1), balconies(2)];

const vents: Point[] = [
  { floor: 0, x: 24, z: 12.3 },
  ...[1, 2].flatMap((floor) => [
    { floor, x: 12.4, z: 8.4 }, { floor, x: 21.6, z: 8.4 }, { floor, x: 12.4, z: 13.6 }, { floor, x: 21.6, z: 13.6 },
  ]),
];

export const apartment: MapDef = {
  id: 'apartment',
  name: 'Frostwood Arms',
  blurb: 'Three floors of flats with an elevator, a stairwell, balconies and a roof. The cougar uses the vents. Leave through the lobby.',
  width: 34,
  depth: 23,
  floorNames: ['Lobby', 'Second floor', 'Third floor', 'Roof'],
  floorLamps: [
    [0, 16.5, 3.375], [0, 17.5, 3.375], [0, 23.5, 8.625], [0, 30.625, 18.5],
    [1, 16.5, 3.375], [1, 6.375, 6.5], [1, 17.375, 3.5], [1, 27.5, 8.625], [1, 15.5, 13.375], [1, 17.5, 13.375], [1, 27.5, 13.375],
    [2, 16.625, 3.5], [2, 6.375, 6.5], [2, 17.5, 3.375], [2, 23.375, 8.5], [2, 16.5, 13.375], [2, 6.375, 15.5], [2, 22.5, 13.375], [2, 27.625, 13.5],
    [3, 22.25, 16.5],
  ],
  roofStyle: 'flat',
  rooms: [
    ...flats.flatMap((f) => f.rooms),
    ...shared.flatMap((f) => f.rooms),
    ...outside.flatMap((f) => f.rooms),
    room(LOBBY, 'lobbyMain', 'Lobby', [11, 13, 12, 6], 'marble', 'panel'),
    room(LOBBY, 'mail', 'Mail room', [3, 14, 8, 5], 'tile', 'plaster'),
    room(LOBBY, 'office', 'Manager’s office', [23, 13, 8, 6], 'carpetGreen', 'panel'),
    room(LOBBY, 'street', 'Street', [1, 19, 32, 4], 'snow', 'brick', { outdoor: true, escape: true }),
    room(ROOF, 'stair3', 'Stair house', [3, 8, 8, 6], 'concrete', 'brick'),
    room(ROOF, 'roof', 'Roof', [[3, 3, 28, 5], [11, 8, 20, 6], [3, 14, 28, 5]], 'roof', 'brick', { outdoor: true }),
  ],
  doors: [
    ...flats.flatMap((f) => f.doors),
    ...shared.flatMap((f) => f.doors),
    ...outside.flatMap((f) => f.doors),
    door(LOBBY, 'h', 16, 19, { kind: 'exit', width: 2 }),
    door(LOBBY, 'h', 15, 13, { kind: 'open', width: 4 }),
    door(LOBBY, 'v', 11, 16),
    door(LOBBY, 'v', 23, 16),
    door(LOBBY, 'v', 17, 7, { kind: 'crawl' }),
    door(ROOF, 'v', 11, 10, { width: 2 }),
  ],
  stairs: [
    { floor: 0, x: 5, z: 8, w: 4, d: 2, dir: '-x' },
    { floor: 1, x: 5, z: 12, w: 4, d: 2, dir: '+x' },
    { floor: 2, x: 5, z: 8, w: 4, d: 2, dir: '-x' },
  ],
  furniture: [
    ...flats.flatMap((f) => f.furniture),
    ...furnish(LOBBY, [
      ['reception', 20, 16, 3], ['plant', 11.5, 13.5], ['plant', 22.5, 18.5], ['couch', 13.2, 18.4, 2], ['tree', 21.8, 13.8],
      ['presents', 15.2, 18.5], ['vending', 26, 9.5], ['mailboxes', 6, 14.25], ['mailboxes', 8.5, 14.25], ['boxes', 4, 18.3],
      ['boxes', 6, 18.3], ['desk', 27, 17.5, 2], ['bookshelf', 29, 13.25], ['armchair', 29.8, 17.8, 2], ['chest', 25, 18.5, 2],
    ]),
    ...furnish(1, [['plant', 27.5, 9.5], ['boxes', 24.5, 9.55]]),
    ...furnish(2, [['vending', 26.5, 9.5], ['plant', 16.5, 12.5]]),
    ...furnish(ROOF, [
      ['acUnit', 8, 5], ['acUnit', 15, 6], ['chimney', 22, 5], ['chimney', 27, 15.5], ['acUnit', 14, 16],
      ['boxes', 21, 16.5], ['acUnit', 24, 11],
    ]),
  ],
  kidSpawns: [
    { floor: 1, x: 8.5, z: 5.8 },
    { floor: 2, x: 25.5, z: 5.8 },
    { floor: 1, x: 25.5, z: 16.2 },
    { floor: 2, x: 8.5, z: 16.2 },
  ],
  cougarSpawn: { floor: ROOF, x: 19, z: 11 },
  vents,
  elevatorFloors: [0, 1, 2],
};
