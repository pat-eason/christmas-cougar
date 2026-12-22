/** Messages between a browser and the game server. Everything is JSON. */
import type { CougarLook, KidLook } from '../cosmetics';
import type { Cougar, GameEvent, InputCommand, Kid, Scent, Trap, World } from '../sim/types';

export const PROTOCOL = 2;
export const MAX_KIDS = 4;
export const HEADSTARTS = [60, 30, 10];
/** Simulation ticks between snapshots: 20 a second. */
export const SNAPSHOT_EVERY = 3;

export type Side = 'kid' | 'cougar';

export interface Looks {
  kid: KidLook;
  cougar: CougarLook;
}

export interface RoomConfig {
  map: number;
  /** How many kids are in the round; bots make up any shortfall. */
  kids: number;
  headstart: number;
}

export interface LobbyPlayer {
  id: number;
  side: Side;
  host: boolean;
  connected: boolean;
}

export type ClientMessage =
  | { t: 'create'; v: number; looks: Looks }
  | { t: 'join'; v: number; looks: Looks; code: string }
  | { t: 'resume'; v: number; code: string; token: string }
  | { t: 'side'; side: Side }
  | { t: 'config'; config: RoomConfig }
  | { t: 'start' }
  | { t: 'ready' }
  | { t: 'input'; seq: number; input: InputCommand }
  | { t: 'leave' };

export type KidSnapshot = Omit<Kid, 'searched'> & { searched: number[] };

/** The world as one player is allowed to know it. */
export interface Snapshot {
  /** The last input of yours that the server has applied. */
  ack: number;
  /** The opening cutscene is running and nothing moves yet. */
  intro: boolean;
  time: number;
  phase: World['phase'];
  headstart: number;
  winner: World['winner'];
  kids: KidSnapshot[];
  cougar: Cougar;
  doors: World['doors'];
  lights: boolean[];
  lamps: boolean[];
  droppedKey: World['droppedKey'];
  traps: (Trap & { id: number })[];
  scents: Scent[];
  garage: World['garage'];
  elevator: World['elevator'];
  cuckoo: World['cuckoo'];
  events: GameEvent[];
}

export type ServerMessage =
  | { t: 'joined'; code: string; you: number; token: string; address: string | null }
  | { t: 'lobby'; players: LobbyPlayer[]; config: RoomConfig; playing: boolean }
  | {
    t: 'load';
    map: number;
    side: Side;
    /** Your kid number, when you are a kid. */
    kid: number;
    headstart: number;
    kidLooks: KidLook[];
    cougarLook: CougarLook;
    resumed: boolean;
  }
  | ({ t: 'snap' } & Snapshot)
  | { t: 'error'; text: string };
