/**
 * Simulation state. Everything here is plain data with no rendering or DOM
 * references, so a server can own it and send it to clients later.
 */
import type { GameMap } from './map';

/** One tick of intent from a player, a bot, or (later) the network. */
export interface InputCommand {
  /** Strafe, positive to the right. */
  moveX: number;
  /** Positive forwards. */
  moveY: number;
  yaw: number;
  pitch: number;
  sprint: boolean;
  run: boolean;
  sneak: boolean;
  /** The following are edge triggered: true only on the tick pressed. */
  interact: boolean;
  toggleLight: boolean;
  /** Kid: lay a trap. Cougar: pounce. */
  primary: boolean;
  /** Kid: hide or put on shoes. Both: ride the elevator. */
  use: boolean;
  /** The interact or use button is still down, for things that take a moment's holding. */
  held: boolean;
  cycle: -1 | 0 | 1;
  focus: boolean;
  holdBreath: boolean;
}

export const emptyInput = (yaw = 0): InputCommand => ({
  moveX: 0, moveY: 0, yaw, pitch: 0, sprint: false, run: false, sneak: false,
  interact: false, toggleLight: false, primary: false, use: false, held: false, cycle: 0, focus: false, holdBreath: false,
});

export type Component = 'marbles' | 'string' | 'bell' | 'bricks' | 'toy' | 'tape';
export type TrapKind = 'marbles' | 'tripwire' | 'bricks' | 'decoy';

export const COMPONENT_NAMES: Record<Component, string> = {
  marbles: 'Marbles', string: 'String', bell: 'Jingle bell', bricks: 'Toy bricks', toy: 'Wind-up toy', tape: 'Tape',
};

export const RECIPES: Record<TrapKind, { name: string; needs: Component[]; blurb: string }> = {
  marbles: { name: 'Marble slick', needs: ['marbles', 'tape'], blurb: 'The cougar slips and is stunned' },
  tripwire: { name: 'Jingle tripwire', needs: ['string', 'bell'], blurb: 'Rings loudly and trips the cougar' },
  bricks: { name: 'Brick minefield', needs: ['bricks', 'tape'], blurb: 'Sore paws: slows the cougar' },
  decoy: { name: 'Wind-up decoy', needs: ['toy', 'bell'], blurb: 'Makes a racket after 4 seconds' },
};

export const TRAP_KINDS = Object.keys(RECIPES) as TrapKind[];

export type NoiseKind =
  | 'step' | 'cougarStep' | 'door' | 'switch' | 'search' | 'breath' | 'pant' | 'gasp' | 'unlock' | 'garage'
  | 'elevator' | 'cuckoo' | 'jingle' | 'yowl' | 'decoy' | 'scratch' | 'pounce' | 'growl' | 'slip' | 'vent';

export interface Noise {
  floor: number;
  x: number;
  z: number;
  loudness: number;
  kind: NoiseKind;
  /** Kid index, or one of the negative ids below. */
  source: number;
  time: number;
}

export const SOURCE_COUGAR = -1;
export const SOURCE_WORLD = -2;

export interface Busy {
  type: 'search' | 'hide' | 'shoes' | 'trap' | 'unlock' | 'break' | 'vault' | 'sniff';
  t: number;
  dur: number;
  target: number;
  label: string;
  /** It was begun with the use button, not the interact one. */
  use?: boolean;
}

export type KidStatus = 'active' | 'hidden' | 'mauled' | 'escaped';

export interface Actor {
  floor: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  speed: number;
  sneaking: boolean;
  busy: Busy | null;
  stride: number;
  /** Online only: this player is not allowed to know where this one is. */
  unseen?: boolean;
}

export interface Kid extends Actor {
  id: number;
  name: string;
  status: KidStatus;
  stamina: number;
  regenWait: number;
  exhausted: boolean;
  sprinting: boolean;
  breath: number;
  holding: boolean;
  winded: boolean;
  breatheT: number;
  scentT: number;
  hideSpot: number;
  returnPos: { x: number; z: number };
  /** Yaw the kid faces out of the hiding spot. */
  hideYaw: number;
  flashlight: boolean;
  flashlightOn: boolean;
  shoesFound: boolean;
  shoesOn: boolean;
  hasKey: boolean;
  inventory: Record<Component, number>;
  recipe: number;
  searched: Set<number>;
}

export interface Cougar extends Actor {
  state: 'ready' | 'pounce' | 'recover' | 'stunned' | 'maul' | 'vent';
  t: number;
  slow: number;
  focus: number;
  pounceDir: { x: number; z: number };
  cooldown: number;
  ventAt: number;
  ventPick: number;
  maulKid: number;
}

export interface Door {
  open: boolean;
  swing: number;
  locked: boolean;
}

export interface Trap {
  kind: TrapKind;
  floor: number;
  x: number;
  z: number;
  owner: number;
  /** Seconds until a decoy starts, then seconds of racket left. */
  timer: number;
  spent: boolean;
  noiseT: number;
}

export interface Scent {
  floor: number;
  x: number;
  z: number;
  time: number;
  strong: boolean;
  kid: number;
}

export type Loot = { type: 'flashlight' } | { type: 'shoes'; owner: number } | { type: 'key' } | { type: 'part'; part: Component };

export type GameEvent =
  | { type: 'noise'; noise: Noise }
  | { type: 'message'; to: 'all' | 'kids' | 'cougar' | number; text: string }
  | { type: 'maul'; kid: number }
  | { type: 'over'; winner: 'kids' | 'cougar' };

export interface World {
  map: GameMap;
  time: number;
  headstart: number;
  phase: 'headstart' | 'hunt' | 'over';
  winner: 'kids' | 'cougar' | null;
  kids: Kid[];
  cougar: Cougar;
  doors: Door[];
  lights: boolean[];
  lamps: boolean[];
  /** How the house looked at lights-out, for spotting what has changed. */
  initialDoors: boolean[];
  initialLights: boolean[];
  loot: Map<number, Loot[]>;
  droppedKey: { floor: number; x: number; z: number } | null;
  traps: Trap[];
  scents: Scent[];
  noises: Noise[];
  events: GameEvent[];
  garage: { door: number; t: number; noiseT: number } | null;
  elevator: { floor: number; target: number; t: number };
  cuckoo: { timer: number; calls: number; cooldown: number; furniture: number } | null;
  rng: () => number;
}
