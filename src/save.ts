/** Preferences kept in the browser between visits. */
import { COUGAR_OPTIONS, DEFAULT_COUGAR, DEFAULT_KID, KID_OPTIONS, type CougarLook, type KidLook } from './cosmetics';
import { DEFAULT_HEADSTART } from './sim/config';

export interface Save {
  kid: KidLook;
  cougar: CougarLook;
  settings: { resolution: string; screen: string; sensitivity: number; invertY: boolean; volume: number; interlace: boolean; look?: number };
  /** Which list of hairstyles `kid.hair` counts along. */
  styles?: number;
  /** The opening story has been watched, or skipped. */
  storySeen?: boolean;
  /** The controller last used to start the game. */
  lastPad?: 'xbox' | 'playstation';
  practice: { side?: 'kid' | 'cougar'; map: number; teammates: number; prey: number; opponent: boolean; headstart: number };
}

const KEY = 'christmas-cougar';
/** Where each of the first five hairstyles went when there came to be nine. */
const RESTYLED = [2, 5, 7, 4, 0];

const defaults = (): Save => ({
  kid: { ...DEFAULT_KID },
  cougar: { ...DEFAULT_COUGAR },
  settings: { resolution: 'ps2', screen: '4:3', sensitivity: 1, invertY: false, volume: 0.7, interlace: false, look: 2 },
  styles: 2,
  practice: { map: 0, teammates: 1, prey: 2, opponent: true, headstart: DEFAULT_HEADSTART },
});

/** Drops cosmetic choices that no longer exist. */
function valid<T extends object>(look: T, options: Record<string, unknown[]>, fallback: T): T {
  const out = { ...fallback, ...look } as Record<string, number>;
  for (const [k, list] of Object.entries(options)) {
    if (!(out[k] >= 0 && out[k] < list.length)) out[k] = (fallback as Record<string, number>)[k];
  }
  return out as T;
}

export function load(): Save {
  const base = defaults();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>;
    // Settings saved before the sixth-generation look start again at 448p.
    if (raw.settings && raw.settings.look !== 2) raw.settings = { ...raw.settings, resolution: 'ps2', look: 2 };
    if (raw.kid && raw.styles !== 2) raw.kid = { ...raw.kid, hair: RESTYLED[raw.kid.hair] ?? base.kid.hair };
    return {
      styles: 2,
      storySeen: raw.storySeen,
      lastPad: raw.lastPad,
      kid: valid({ ...base.kid, ...raw.kid }, KID_OPTIONS, base.kid),
      cougar: valid({ ...base.cougar, ...raw.cougar }, COUGAR_OPTIONS, base.cougar),
      settings: { ...base.settings, ...raw.settings },
      practice: { ...base.practice, ...raw.practice },
    };
  } catch {
    return base;
  }
}

export function store(save: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Private browsing: preferences just last for this visit.
  }
}
