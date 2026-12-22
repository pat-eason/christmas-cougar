/** Tuning values. Distances are metres, times are seconds. */

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const FLOOR_H = 3;
export const WALL_T = 0.15;

export const KID = {
  radius: 0.25,
  speed: { sneak: 1.4, walk: 2.6, run: 4.1, sprint: 5.6 },
  staminaMax: 100,
  sprintDrain: 22,
  regen: 14,
  regenDelay: 1,
  /** Below this stamina the kid pants, louder the lower it gets. */
  pantBelow: 65,
  exhaustedUntil: 30,
  breathMax: 8,
  breathRegen: 2.5,
  eyeStand: 1.12,
  eyeSneak: 0.8,
  /** Seconds of holding the button to get into a hiding place. */
  hideTime: 0.8,
};

export const COUGAR = {
  radius: 0.36,
  speed: { sneak: 1.8, walk: 3.2, sprint: 6.0 },
  pounceSpeed: 11,
  pounceTime: 0.42,
  recoverTime: 0.75,
  catchRadius: 0.85,
  swipeReach: 1.15,
  maulTime: 6,
  /** Standing still and focusing this long reaches full sense strength. */
  focusRamp: 0.9,
  senseRange: 16,
};

/** Radius in metres at which a noise can be heard in open air. */
export const NOISE = {
  stepSneak: 1.6,
  stepWalk: 5,
  stepRun: 11,
  stepSprint: 17,
  door: 9,
  doorQuiet: 2.5,
  switch: 3,
  search: 5,
  breath: 3.2,
  gasp: 9,
  pantMax: 11,
  unlock: 8,
  garage: 40,
  elevator: 24,
  cuckoo: 34,
  jingle: 26,
  yowl: 30,
  decoy: 26,
  scratch: 20,
  scream: 200,
};

/** At or above this radius a heard noise shows on the cougar's screen border. */
export const LOUD_NOISE = 8;

export const SCENT_LIFE = 25;
export const DEFAULT_HEADSTART = 60;

/** Seconds of the opening cutscene, during which the world holds still. */
export const INTRO_LENGTH = 13.6;
