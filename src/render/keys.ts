/** Hand-keyed motion: a value's journey through time, one beat after another. */

/**
 * How a key is arrived at. `io` eases both ends, `in` starts slow and hits
 * hard, `out` leaves fast and settles, `over` flies past and springs back,
 * `lin` is steady and `cut` jumps.
 */
export type Ease = 'io' | 'in' | 'out' | 'over' | 'lin' | 'cut';
export type Keys = readonly (readonly [time: number, value: number, ease?: Ease])[];

export const EASES: Record<Ease, (t: number) => number> = {
  io: (t) => t * t * (3 - 2 * t),
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  over: (t) => 1 + 2.9 * (t - 1) ** 3 + 1.9 * (t - 1) ** 2,
  lin: (t) => t,
  cut: () => 0,
};

/** The value of a track at time `t`; the ends hold. */
export function at(t: number, keys: Keys): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, b, ease = 'io'] = keys[i];
    if (t >= t1) continue;
    const [t0, a] = keys[i - 1];
    return a + (b - a) * EASES[ease]((t - t0) / (t1 - t0));
  }
  return keys[keys.length - 1][1];
}

/** 0 before `from`, 1 after `to`, eased between. */
export const ramp = (t: number, from: number, to: number, ease: Ease = 'io') => at(t, [[from, 0], [to, 1, ease]]);

/** Up over `rise`, held, and back down over `fall`: how much a hold applies. */
export const held = (t: number, from: number, to: number, rise = 0.15, fall = 0.2) =>
  Math.min(ramp(t, from, from + rise), 1 - ramp(t, to - fall, to));
