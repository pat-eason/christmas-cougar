import type { MapDef } from '../sim/map';
import { door, furnish, room } from './helpers';

const BASEMENT = 0;
const GROUND = 1;
const UPSTAIRS = 2;

export const house: MapDef = {
  id: 'house',
  name: 'Maple Court',
  blurb: 'A suburban house: finished basement, garage, and bedrooms upstairs. Leave by the front door, back door or garage.',
  width: 30,
  depth: 24,
  floorNames: ['Basement', 'Ground floor', 'Upstairs'],
  floorLamps: [
    [1, 6.375, 5.5], [1, 6.375, 12.5], [1, 17.375, 17.5],
    [2, 23.625, 8.5], [2, 23.625, 18.5],
  ],
  roofStyle: 'gable',
  rooms: [
    room(BASEMENT, 'rec', 'Rec room', [6, 5, 11, 9], 'carpetGreen', 'panel'),
    room(BASEMENT, 'laundry', 'Laundry', [6, 14, 5, 5], 'tile', 'plaster'),
    room(BASEMENT, 'storage', 'Storage', [11, 14, 6, 5], 'concrete', 'concreteWall'),
    room(BASEMENT, 'garage', 'Garage', [17, 5, 7, 14], 'concrete', 'concreteWall'),
    room(BASEMENT, 'driveway', 'Driveway', [17, 19, 13, 5], 'snow', 'siding', { outdoor: true, escape: true }),

    room(GROUND, 'hall', 'Front hall', [11, 5, 6, 14], 'wood', 'wallpaperGreen'),
    room(GROUND, 'study', 'Study', [6, 5, 5, 6], 'wood', 'panel'),
    room(GROUND, 'living', 'Living room', [6, 11, 5, 8], 'carpetRed', 'wallpaperRed'),
    room(GROUND, 'kitchen', 'Kitchen', [17, 5, 7, 7], 'checker', 'plaster'),
    room(GROUND, 'dining', 'Dining room', [17, 12, 7, 7], 'wood', 'wallpaperBlue'),
    room(GROUND, 'front', 'Front yard', [0, 19, 17, 5], 'snow', 'siding', { outdoor: true, escape: true }),
    room(GROUND, 'back', 'Back yard', [0, 1, 30, 4], 'snow', 'siding', { outdoor: true, escape: true }),

    room(UPSTAIRS, 'landing', 'Upstairs hall', [11, 5, 6, 14], 'carpetGreen', 'wallpaperGreen'),
    room(UPSTAIRS, 'bed1', "Timmy's room", [6, 5, 5, 7], 'carpetBlue', 'wallpaperBlue'),
    room(UPSTAIRS, 'bed2', "Susie's room", [6, 12, 5, 7], 'carpetRed', 'wallpaperRed'),
    room(UPSTAIRS, 'bath', 'Bathroom', [17, 5, 4, 6], 'tile', 'bathTile'),
    room(UPSTAIRS, 'office', 'Sewing room', [21, 5, 3, 6], 'wood', 'plaster'),
    room(UPSTAIRS, 'master', "Parents' room", [17, 11, 7, 8], 'carpetGreen', 'wallpaperGreen'),
  ],
  doors: [
    door(BASEMENT, 'v', 17, 6),
    door(BASEMENT, 'h', 8, 14),
    door(BASEMENT, 'h', 12, 14),
    door(BASEMENT, 'v', 11, 16),
    door(BASEMENT, 'v', 17, 16),
    door(BASEMENT, 'h', 19, 19, { kind: 'garage', width: 3 }),

    door(GROUND, 'h', 13, 19, { kind: 'exit' }),
    door(GROUND, 'h', 13, 5, { kind: 'exit' }),
    door(GROUND, 'v', 11, 16),
    door(GROUND, 'v', 11, 7),
    door(GROUND, 'v', 17, 7),
    door(GROUND, 'v', 17, 15, { kind: 'open', width: 2 }),
    door(GROUND, 'h', 20, 12),
    door(GROUND, 'h', 22, 12, { kind: 'crawl' }),
    door(GROUND, 'h', 7, 11),

    door(UPSTAIRS, 'v', 11, 7),
    door(UPSTAIRS, 'v', 11, 15),
    door(UPSTAIRS, 'v', 17, 15),
    door(UPSTAIRS, 'v', 17, 7),
    door(UPSTAIRS, 'h', 22, 11),
    door(UPSTAIRS, 'h', 7, 12, { kind: 'crawl' }),
  ],
  stairs: [
    { floor: GROUND, x: 11, z: 9, w: 2, d: 5, dir: '-z' },
    { floor: BASEMENT, x: 15, z: 9, w: 2, d: 5, dir: '+z' },
  ],
  furniture: [
    ...furnish(BASEMENT, [
      ['couch', 9, 7.4, 0], ['coffeeTable', 9, 9.2], ['tv', 9, 12.6, 2], ['poolTable', 12.7, 8.2],
      ['chest', 6.7, 5.5], ['shelf', 11, 5.35], ['armchair', 6.7, 10.8, 1], ['boxes', 6.8, 13.2],
      ['washer', 6.55, 15, 1], ['washer', 6.55, 16, 1], ['sink', 6.4, 17.6, 1], ['shelf', 8.6, 18.65, 2], ['boxes', 10.2, 18.3],
      ['boxes', 12, 18.3], ['boxes', 13.6, 18.3], ['shelf', 15.6, 18.65, 2], ['chest', 16.3, 14.6],
      ['car', 21.3, 11.5], ['workbench', 20, 5.5], ['shelf', 23.6, 8, 3], ['shelf', 23.6, 15, 3],
      ['boxes', 18, 12], ['boxes', 23.2, 17.8],
    ]),
    ...furnish(GROUND, [
      ['fireplace', 6.35, 15, 1], ['coffeeTable', 7.95, 15, 1], ['couch', 9.2, 15, 3], ['tree', 6.8, 18.1],
      ['presents', 8.1, 18.3], ['stocking', 6.15, 13.6, 1], ['curtain', 9.6, 18.7, 2], ['tv', 9.6, 11.35],
      ['desk', 7.4, 5.5], ['chair', 7.4, 6.4], ['bookshelf', 9.5, 5.3], ['chest', 6.6, 9.4, 1], ['armchair', 9.8, 10.2, 2],
      ['dresser', 16.65, 5.9, 3], ['bench', 11.42, 17.96, 1], ['curtain', 15.9, 18.7, 2], ['plant', 11.45, 5.5],
      ['counter', 19, 5.45], ['counter', 21.1, 5.45], ['fridge', 23.45, 6.2, 3], ['stove', 23.55, 7.8, 3],
      ['sink', 23.6, 9.4, 3], ['island', 20.4, 8.6],
      ['table', 20.5, 15.5], ['chair', 20, 14.6], ['chair', 21, 14.6], ['chair', 20, 16.4, 2], ['chair', 21, 16.4, 2],
      ['shelf', 23.6, 14.2, 3], ['curtain', 20.5, 18.7, 2], ['presents', 23.3, 18.4],
    ]),
    ...furnish(UPSTAIRS, [
      ['bed', 6.75, 6.15], ['bed', 9, 11.2, 1], ['nightstand', 7.8, 5.4], ['wardrobe', 6.45, 9.3, 1], ['chest', 10.2, 5.5],
      ['bed', 6.75, 17.75], ['bed', 9.9, 17.75], ['wardrobe', 6.45, 14, 1], ['dresser', 9.2, 12.35],
      ['nightstand', 8.3, 18.6], ['chest', 8.9, 14.2],
      ['doubleBed', 22.8, 15, 3], ['nightstand', 23.6, 13.35, 3], ['nightstand', 23.6, 16.65, 3], ['wardrobe', 19.5, 11.45],
      ['dresser', 19.5, 18.65, 2], ['curtain', 22, 18.7, 2], ['armchair', 17.7, 18.3],
      ['bathtub', 19, 5.5], ['toilet', 20.55, 8.2, 3], ['sink', 20.65, 9.8, 3],
      ['sewingDesk', 23.55, 7, 3], ['chair', 22.64, 7, 1], ['bookshelf', 22.4, 5.3], ['plant', 21.5, 9],
      ['sideboard', 11.44, 17.45, 1], ['bench', 16.57, 12, 3], ['bookshelf', 14.8, 5.3], ['dresser', 12, 5.35], ['plant', 16.5, 18.5],
    ]),
  ],
  kidSpawns: [
    { floor: UPSTAIRS, x: 8, z: 6.4 },
    { floor: UPSTAIRS, x: 8.2, z: 17.2 },
    { floor: UPSTAIRS, x: 9, z: 10 },
    { floor: UPSTAIRS, x: 9, z: 15.8 },
  ],
  cougarSpawn: { floor: GROUND, x: 7.2, z: 13.4 },
};
