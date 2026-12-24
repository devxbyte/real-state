import type { Item, Plan } from "../data/plans.ts";
import { getBlockers } from "../geometry/walls.ts";

const FOOT: Record<string, (i: Item) => [number, number]> = {
  sofa: (i) => [i.w ?? 2.2, 0.95], bed: (i) => [(i.w ?? 1.8) + 0.1, 2.15], nightstand: () => [0.46, 0.38], wardrobe: (i) => [i.w ?? 2, 0.6],
  counter: (i) => [i.w ?? 2, 0.62], counterBase: (i) => [i.w ?? 2, 0.62], island: (i) => [i.w ?? 3, 1.1], fridge: () => [0.74, 0.7], diningTable: (i) => [i.w ?? 1.8, 0.95],
  desk: (i) => [i.w ?? 1.6, 0.68], shelf: (i) => [i.w ?? 1.8, 0.32], console: (i) => [i.w ?? 1.2, 0.34], sideboard: () => [2.4, 0.5], bathtub: (i) => [i.w ?? 1.6, 0.8],
  vanity: (i) => [i.w ?? 1.2, 0.5], wc: () => [0.4, 0.6], shower: (i) => [i.w ?? 1, i.d ?? 1], coffeeRound: () => [1.2, 1.2], coffeeRect: () => [0.6, 1.2],
  lounge: () => [0.8, 0.8], plant: () => [0.45, 0.45], planter: (i) => [i.w ?? 1.2, 0.36], outdoorSet: () => [0.75, 1.7], chair: () => [0.46, 0.5], stool: () => [0.38, 0.36], side: () => [0.5, 0.45], rug: (i) => [i.w ?? 2, i.d ?? 3], tv: (i) => [i.w ?? 1.4, 0.06],
};
export function footprint(i: Item): [number, number] | null {
  return FOOT[i.k]?.(i) ?? null;
}

const STEP = 0.2;
const RADIUS = 0.22;

/** Walkable grid for one plan, with collision and shortest paths. */
export class Walker {
  private nx: number;
  private nz: number;
  private free: Uint8Array;
  private z1: number;
  private rects: [number, number, number, number][];

  private plan: Plan;

  constructor(plan: Plan) {
    this.plan = plan;
    this.rects = getBlockers(plan);
    for (const i of plan.items) {
      if (i.k === "rug" || i.k === "tv") continue;
      const f = footprint(i);
      if (!f) continue;
      const a = ((i.r ?? 0) * Math.PI) / 180;
      const [c, s] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
      const w = (f[0] * c + f[1] * s) / 2;
      const d = (f[0] * s + f[1] * c) / 2;
      this.rects.push([i.x - w, i.z - d, i.x + w, i.z + d]);
    }
    this.z1 = Math.max(plan.depth, ...plan.balconies.map((b) => b.z1));
    this.nx = Math.ceil(plan.width / STEP) + 1;
    this.nz = Math.ceil(this.z1 / STEP) + 1;
    this.free = new Uint8Array(this.nx * this.nz);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) this.free[j * this.nx + i] = this.isFree(i * STEP, j * STEP) ? 1 : 0;
  }
  isFree(x: number, z: number) {
    const inRoom = this.plan.rooms.some((r) => r.kind !== "core" && x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);
    const onBalcony = this.plan.balconies.some((b) => x > b.x0 + 0.3 && x < b.x1 - 0.3 && z >= b.z0 - 0.1 && z < b.z1 - 0.3);
    if (!inRoom && !onBalcony) return false;
    for (const [a, b, c, d] of this.rects) {
      const dx = x - Math.min(c, Math.max(a, x));
      const dz = z - Math.min(d, Math.max(b, z));
      if (dx * dx + dz * dz < RADIUS * RADIUS) return false;
    }
    return true;
  }
  nearest(x: number, z: number): [number, number] | null {
    if (this.isFree(x, z)) return [x, z];
    let best: [number, number] | null = null;
    let bd = 9;
    for (let j = 0; j < this.nz; j++)
      for (let i = 0; i < this.nx; i++) {
        if (!this.free[j * this.nx + i]) continue;
        const d = (i * STEP - x) ** 2 + (j * STEP - z) ** 2;
        if (d < bd) { bd = d; best = [i * STEP, j * STEP]; }
      }
    return best;
  }
  /** Moves by (dx, dz), sliding along whatever it touches. */
  slide(x: number, z: number, dx: number, dz: number): [number, number] {
    if (this.isFree(x + dx, z + dz)) return [x + dx, z + dz];
    if (this.isFree(x + dx, z)) return [x + dx, z];
    if (this.isFree(x, z + dz)) return [x, z + dz];
    return [x, z];
  }
  private clear(a: [number, number], b: [number, number]) {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.08);
    for (let i = 1; i < n; i++) if (!this.isFree(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) return false;
    return true;
  }
  path(from: [number, number], goal: [number, number]): [number, number][] {
    const to = this.nearest(...goal);
    if (!to) return [];
    if (this.clear(from, to)) return [to];
    const { nx, nz, free } = this;
    const cell = (p: [number, number]) => {
      const [i, j] = [Math.round(p[0] / STEP), Math.round(p[1] / STEP)];
      let best = -1, bd = 1e9;
      for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) {
        const [a, b] = [i + u, j + v];
        if (a < 0 || b < 0 || a >= nx || b >= nz || !free[b * nx + a]) continue;
        const d = (a * STEP - p[0]) ** 2 + (b * STEP - p[1]) ** 2;
        if (d < bd) { bd = d; best = b * nx + a; }
      }
      return best;
    };
    const [s, g] = [cell(from), cell(to)];
    if (s < 0 || g < 0) return [];
    // Dijkstra over bucketed integer costs (5 straight, 7 diagonal).
    const dist = new Int32Array(nx * nz).fill(1e9);
    const prev = new Int32Array(nx * nz).fill(-1);
    const buckets: number[][] = [[s]];
    dist[s] = 0;
    for (let d = 0; d < buckets.length; d++) {
      for (const c of buckets[d] ?? []) {
        if (dist[c] !== d) continue;
        if (c === g) { d = buckets.length; break; }
        const [ci, cj] = [c % nx, Math.floor(c / nx)];
        for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
          const [a, b] = [ci + u, cj + v];
          if ((!u && !v) || a < 0 || b < 0 || a >= nx || b >= nz) continue;
          const n = b * nx + a;
          if (!free[n] || (u && v && (!free[cj * nx + a] || !free[b * nx + ci]))) continue;
          const nd = d + (u && v ? 7 : 5);
          if (nd < dist[n]) { dist[n] = nd; prev[n] = c; (buckets[nd] ??= []).push(n); }
        }
      }
    }
    if (prev[g] < 0) return [];
    const cells: [number, number][] = [to];
    for (let c = g; c !== s && c >= 0; c = prev[c]) cells.push([(c % nx) * STEP, Math.floor(c / nx) * STEP]);
    cells.reverse();
    // Pull the string tight.
    const out: [number, number][] = [];
    let at = from;
    let i = 0;
    while (i < cells.length) {
      let j = cells.length - 1;
      while (j > i && !this.clear(at, cells[j])) j--;
      at = cells[j];
      out.push(at);
      i = j + 1;
    }
    return out;
  }
}
