/**
 * How a cat places its feet: the timing of each paw, and the inverse
 * kinematics that puts a jointed leg on the spot.
 */

/** Order: left fore, right fore, left hind, right hind. */
const WALK = [0.25, 0.75, 0, 0.5];
/** A rotary gallop: both hind paws drive, then both fore paws catch. */
const GALLOP = [0.62, 0.5, 0, 0.12];

export interface Step {
  /** Fore/aft offset from the rest position. Negative is forward. */
  z: number;
  /** 0..1 height of the swing. */
  lift: number;
  /** How far the paw flicks back under as it leaves the ground. */
  curl: number;
  /** 0..1 weight carried, which is what makes the shoulder blades rise. */
  load: number;
  /** 0..1 through whichever of stance or swing the paw is in. */
  k: number;
  grounded: boolean;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

export function step(leg: number, cycle: number, run: number, duty: number, stride: number): Step {
  const offset = WALK[leg] + (GALLOP[leg] - WALK[leg]) * run;
  const u = (((cycle - offset) % 1) + 1) % 1;
  if (u < duty) {
    const k = u / duty;
    // Planted: the paw travels straight back at the speed the body moves forward.
    return { z: stride * (k - 0.5), lift: 0, curl: -Math.max(0, k - 0.78) * 2.2, load: Math.sin(Math.PI * k), k, grounded: true };
  }
  const k = (u - duty) / (1 - duty);
  return {
    z: stride * (0.5 - smooth(k)),
    lift: Math.pow(Math.sin(Math.PI * k), 0.7),
    curl: -0.48 * (1 - k) - Math.sin(Math.PI * k) * (0.65 + run * 0.45),
    load: 0,
    k,
    grounded: false,
  };
}

/** A point in the side-on (height, depth) plane of a leg. */
export interface P {
  y: number;
  z: number;
}

/** Direction of a segment, in the sense that rotation about x adds to it. */
export const angle = (from: P, to: P) => Math.atan2(to.z - from.z, to.y - from.y);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Two-bone reach from `root` to `target`. `bend` is which way the middle joint
 * points: 1 puts it behind (an elbow), -1 in front (a knee).
 */
export function reach(root: P, target: P, a: number, b: number, bend: 1 | -1): { upper: number; lower: number } {
  const direction = angle(root, target);
  // Ease into full stretch and full fold: a hard stop there makes joints snap.
  const most = a + b;
  const soft = most * 0.9;
  let distance = Math.max(most * 0.45, Math.hypot(target.y - root.y, target.z - root.z));
  if (distance > soft) distance = soft + (most * 0.995 - soft) * (1 - Math.exp(-(distance - soft) / (most - soft)));
  const inner = Math.acos((a * a + distance * distance - b * b) / (2 * a * distance));
  const upper = direction - bend * inner;
  const joint = { y: root.y + Math.cos(upper) * a, z: root.z + Math.sin(upper) * a };
  const end = { y: root.y + Math.cos(direction) * distance, z: root.z + Math.sin(direction) * distance };
  return { upper, lower: angle(joint, end) };
}
