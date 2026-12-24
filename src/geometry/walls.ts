import type { Opening, Plan, Room } from "../data/plans.ts";

export interface Wall {
  axis: "x" | "z";
  at: number;
  from: number;
  to: number;
  t: number;
  external: boolean;
  openings: Opening[];
}

const E = 0.01;
const uniq = (a: number[]) => [...new Set(a.map((n) => +n.toFixed(3)))].sort((x, y) => x - y);
const at = (rooms: Room[], x: number, z: number) => rooms.find((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);

/** Derives wall runs from room rectangles: a wall exists wherever two different groups meet. */
export function getWalls(plan: Plan): Wall[] {
  const xs = uniq(plan.rooms.flatMap((r) => [r.x0, r.x1]));
  const zs = uniq(plan.rooms.flatMap((r) => [r.z0, r.z1]));
  const walls: Wall[] = [];
  const scan = (axis: "x" | "z", lines: number[], cuts: number[]) => {
    for (const line of lines) {
      let run: Wall | null = null;
      for (let i = 0; i < cuts.length - 1; i++) {
        const mid = (cuts[i] + cuts[i + 1]) / 2;
        const a = axis === "z" ? at(plan.rooms, line - E, mid) : at(plan.rooms, mid, line - E);
        const b = axis === "z" ? at(plan.rooms, line + E, mid) : at(plan.rooms, mid, line + E);
        const wall = (a || b) && a?.group !== b?.group;
        const external = !a || !b;
        if (wall && run && run.external === external) run.to = cuts[i + 1];
        else if (wall) {
          run = { axis, at: line, from: cuts[i], to: cuts[i + 1], t: external ? 0.22 : 0.12, external, openings: [] };
          walls.push(run);
        } else run = null;
      }
    }
  };
  scan("z", xs, zs);
  scan("x", zs, xs);

  for (const o of plan.openings) {
    const w = walls.find((w) => w.axis === o.axis && Math.abs(w.at - o.at) < E && o.from >= w.from - E && o.to <= w.to + E);
    if (!w) throw new Error(`${plan.id}: opening at ${o.axis}=${o.at} (${o.from}-${o.to}) is not on a wall`);
    w.openings.push(o);
  }
  const base = walls.map((w) => ({ ...w }));
  for (const w of walls) {
    w.openings.sort((a, b) => a.from - b.from);
    // Close corners: run each end to the far face of the wall it meets.
    const reach = (p: number) =>
      Math.max(0, ...base.filter((o) => o.axis !== w.axis && Math.abs(o.at - p) < E && o.from <= w.at + E && o.to >= w.at - E).map((o) => o.t / 2));
    const f = reach(w.from);
    const t = reach(w.to);
    w.from -= f;
    w.to += t;
  }
  return walls;
}

export const HEAD = 2.72;
export const headOf = (o: Opening) => (o.kind === "open" ? 2.55 : o.kind === "door" ? 2.15 : HEAD);
export const sillOf = (o: Opening) => (o.kind === "window" ? (o.sill ?? 0.06) : 0);

/** Solid footprint rectangles that block a walker. */
export function getBlockers(plan: Plan): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const w of getWalls(plan)) {
    let p = w.from;
    const push = (a: number, b: number) => {
      if (b - a < 0.02) return;
      out.push(w.axis === "x" ? [a, w.at - w.t / 2, b, w.at + w.t / 2] : [w.at - w.t / 2, a, w.at + w.t / 2, b]);
    };
    for (const o of w.openings) {
      if (o.kind === "window" || o.entry) continue;
      push(p, o.from);
      p = o.to;
    }
    push(p, w.to);
  }
  return out;
}
