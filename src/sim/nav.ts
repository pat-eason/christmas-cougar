/** A* over a half-metre grid. Stairs link floors because nav moves use the same rule bodies do. */
import { COUGAR, KID } from './config';
import { stairProgress, type GameMap } from './map';
import { overlaps, type SolidTest } from './physics';

export interface NavPoint {
  floor: number;
  x: number;
  z: number;
}

export interface NavGoal {
  floor: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  reach: number;
}

export const pointGoal = (p: NavPoint, reach: number): NavGoal =>
  ({ floor: p.floor, x0: p.x, z0: p.z, x1: p.x, z1: p.z, reach });

const STEP = 0.5;

function floorAfter(map: GameMap, floor: number, x: number, z: number): number {
  for (const s of map.stairs) {
    if (s.floor !== floor && s.floor + 1 !== floor) continue;
    const t = stairProgress(s, x, z);
    if (t !== null) return t > 0.5 ? s.floor + 1 : s.floor;
  }
  return floor;
}

export class Nav {
  readonly cols: number;
  readonly rows: number;
  private readonly links: Int32Array;
  private readonly g: Float32Array;
  private readonly parent: Int32Array;
  private readonly seen: Int32Array;
  private readonly closed: Int32Array;
  private run = 0;

  constructor(private readonly map: GameMap, who: 'kid' | 'cougar') {
    this.cols = map.width * 2 + 1;
    this.rows = map.depth * 2 + 1;
    const r = who === 'kid' ? KID.radius : COUGAR.radius;
    const solid: SolidTest = (c) => {
      if (who === 'kid' && c.block === 'cougar') return false;
      if (c.door === undefined) return true;
      // Kids route through doors; the cougar may never leave the building.
      return who === 'cougar' && map.doors[c.door].rooms.some((i) => i >= 0 && map.rooms[i].escape);
    };
    const count = this.cols * this.rows * map.floors;
    const free = new Uint8Array(count);
    for (let f = 0; f < map.floors; f++) {
      for (let j = 0; j < this.rows; j++) {
        for (let i = 0; i < this.cols; i++) {
          const x = i * STEP;
          const z = j * STEP;
          const inside = [-0.01, 0.01].some((dx) => [-0.01, 0.01].some((dz) => {
            const cx = Math.floor(x + dx);
            const cz = Math.floor(z + dz);
            return cx >= 0 && cz >= 0 && cx < map.width && cz < map.depth && map.cells[f][cz * map.width + cx] >= 0;
          }));
          if (inside && !overlaps(map, f, x, z, r, solid)) free[this.index(f, i, j)] = 1;
        }
      }
    }
    this.links = new Int32Array(count * 8).fill(-1);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (let f = 0; f < map.floors; f++) {
      for (let j = 0; j < this.rows; j++) {
        for (let i = 0; i < this.cols; i++) {
          const from = this.index(f, i, j);
          if (!free[from]) continue;
          dirs.forEach(([di, dj], d) => {
            const ni = i + di;
            const nj = j + dj;
            if (ni < 0 || nj < 0 || ni >= this.cols || nj >= this.rows) return;
            const nf = floorAfter(map, f, ni * STEP, nj * STEP);
            const to = this.index(nf, ni, nj);
            if (!free[to]) return;
            if (overlaps(map, f, (i + di / 2) * STEP, (j + dj / 2) * STEP, r, solid)) return;
            // No cutting corners on diagonals.
            if (di && dj && (!free[this.index(f, ni, j)] || !free[this.index(f, i, nj)])) return;
            this.links[from * 8 + d] = to;
          });
        }
      }
    }
    this.g = new Float32Array(count);
    this.parent = new Int32Array(count);
    this.seen = new Int32Array(count);
    this.closed = new Int32Array(count);
  }

  private index(f: number, i: number, j: number): number {
    return (f * this.rows + j) * this.cols + i;
  }

  private point(n: number): NavPoint {
    const i = n % this.cols;
    const rest = (n - i) / this.cols;
    const j = rest % this.rows;
    return { floor: (rest - j) / this.rows, x: i * STEP, z: j * STEP };
  }

  /** The nearest node with any links to a world position. */
  private nearest(p: NavPoint): number {
    const ci = Math.round(p.x / STEP);
    const cj = Math.round(p.z / STEP);
    let best = -1;
    let bestD = Infinity;
    for (let radius = 0; radius <= 3 && best < 0; radius++) {
      for (let j = cj - radius; j <= cj + radius; j++) {
        for (let i = ci - radius; i <= ci + radius; i++) {
          if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) continue;
          const n = this.index(p.floor, i, j);
          if (!this.links.subarray(n * 8, n * 8 + 8).some((l) => l >= 0)) continue;
          const d = Math.hypot(i * STEP - p.x, j * STEP - p.z);
          if (d < bestD) {
            bestD = d;
            best = n;
          }
        }
      }
    }
    return best;
  }

  findPath(from: NavPoint, goal: NavGoal): NavPoint[] | null {
    const start = this.nearest(from);
    if (start < 0) return null;
    const run = ++this.run;
    const heap: [number, number][] = [];
    const push = (node: number, pri: number) => {
      heap.push([pri, node]);
      let i = heap.length - 1;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (heap[up][0] <= heap[i][0]) break;
        [heap[up], heap[i]] = [heap[i], heap[up]];
        i = up;
      }
    };
    const pop = () => {
      const top = heap[0][1];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    const gap = (p: NavPoint) =>
      Math.hypot(p.x - Math.max(goal.x0, Math.min(p.x, goal.x1)), p.z - Math.max(goal.z0, Math.min(p.z, goal.z1)));

    this.g[start] = 0;
    this.seen[start] = run;
    this.parent[start] = -1;
    push(start, 0);
    while (heap.length) {
      const n = pop();
      if (this.closed[n] === run) continue;
      this.closed[n] = run;
      const p = this.point(n);
      if (p.floor === goal.floor && gap(p) <= goal.reach) {
        const path: NavPoint[] = [];
        for (let k = n; k >= 0; k = this.parent[k]) path.push(this.point(k));
        return path.reverse();
      }
      for (let d = 0; d < 8; d++) {
        const to = this.links[n * 8 + d];
        if (to < 0 || this.closed[to] === run) continue;
        const cost = this.g[n] + (d < 4 ? STEP : STEP * Math.SQRT2);
        if (this.seen[to] === run && cost >= this.g[to]) continue;
        this.seen[to] = run;
        this.g[to] = cost;
        this.parent[to] = n;
        const q = this.point(to);
        push(to, cost + gap(q) + Math.abs(q.floor - goal.floor) * 6);
      }
    }
    return null;
  }
}
