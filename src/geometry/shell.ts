import { CEILING, type Plan } from "../data/plans.ts";
import { getWalls, headOf, sillOf } from "./walls.ts";
import type { MeshData } from "./furniture.ts";

export type V3 = [number, number, number];
/** A flat patch of the interior that owns a rectangle of the lightmap. */
export interface Chart {
  o: V3;
  u: V3;
  v: V3;
  n: V3;
  w: number;
  h: number;
  /** Atlas position in texels, set by packing. */
  px: number;
  py: number;
  tw: number;
  th: number;
}
export interface ShellMesh extends MeshData {
  uv1: number[];
  /** One entry per triangle. */
  chart: number[];
}

export function buildShell(plan: Plan, density: number) {
  const charts: Chart[] = [];
  const meshes = new Map<string, ShellMesh>();
  const patches: { mat: string; chart: number; u0: number; v0: number; u1: number; v1: number }[] = [];
  const addChart = (o: V3, u: V3, v: V3, w: number, h: number) => {
    const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    charts.push({ o, u, v, n, w, h, px: 0, py: 0, tw: Math.max(2, Math.ceil(w * density) + 1), th: Math.max(2, Math.ceil(h * density) + 1) });
    return charts.length - 1;
  };
  const patch = (mat: string, chart: number, u0: number, v0: number, u1: number, v1: number) => {
    if (u1 - u0 > 1e-4 && v1 - v0 > 1e-4) patches.push({ mat, chart, u0, v0, u1, v1 });
  };

  const FLOOR = { living: "parquet", kitchen: "marble", passage: "parquet", bed: "parquet", study: "parquet", dresser: "parquet", bath: "bathfloor", core: "" };
  for (const r of plan.rooms) {
    if (r.kind === "core") continue;
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    const f = addChart([r.x0, 0, r.z1], [1, 0, 0], [0, 0, -1], w, d);
    patch(FLOOR[r.kind], f, 0, 0, w, d);
    const c = addChart([r.x0, CEILING, r.z0], [1, 0, 0], [0, 0, 1], w, d);
    patch("ceiling", c, 0, 0, w, d);
  }

  for (const w of getWalls(plan)) {
    const len = w.to - w.from;
    for (const side of [-1, 1] as const) {
      const face = w.at + (side * w.t) / 2;
      const probe = (p: number) =>
        plan.rooms.find((r) =>
          w.axis === "x" ? p > r.x0 && p < r.x1 && w.at + side * 0.02 > r.z0 && w.at + side * 0.02 < r.z1 : p > r.z0 && p < r.z1 && w.at + side * 0.02 > r.x0 && w.at + side * 0.02 < r.x1);
      // Direction is chosen so that u x v points into the room.
      const flip = (w.axis === "x") !== (side === 1);
      const start = flip ? w.to : w.from;
      const s = flip ? -1 : 1;
      const o: V3 = w.axis === "x" ? [start, 0, face] : [face, 0, start];
      const u: V3 = w.axis === "x" ? [s, 0, 0] : [0, 0, s];
      let chart = -1;
      // Split at room boundaries so tiled baths and painted rooms can share one wall line.
      const cuts = [w.from, w.to, ...plan.rooms.flatMap((r) => (w.axis === "x" ? [r.x0, r.x1] : [r.z0, r.z1]))]
        .filter((c) => c >= w.from && c <= w.to)
        .sort((a, b) => a - b)
        .filter((c, i, a) => !i || c - a[i - 1] > 1e-3);
      for (let i = 0; i < cuts.length - 1; i++) {
        const [a, b] = [cuts[i], cuts[i + 1]];
        const r = probe((a + b) / 2) ?? probe(Math.min(Math.max((a + b) / 2, w.from + 0.3), w.to - 0.3));
        if (!r || r.kind === "core") continue;
        if (chart < 0) chart = addChart(o, u, [0, 1, 0], len, CEILING);
        const mat = r.kind === "bath" ? "bathtile" : "wall";
        const put = (p: number, q: number, y0: number, y1: number) => {
          const lo = Math.max(p, a);
          const hi = Math.min(q, b);
          if (hi <= lo) return;
          if (flip) patch(mat, chart, w.to - hi, y0, w.to - lo, y1);
          else patch(mat, chart, lo - w.from, y0, hi - w.from, y1);
        };
        let p = w.from;
        for (const op of w.openings) {
          put(p, op.from, 0, CEILING);
          put(op.from, op.to, 0, sillOf(op));
          put(op.from, op.to, headOf(op), CEILING);
          p = op.to;
        }
        put(p, w.to, 0, CEILING);
      }
    }
    // Reveals.
    for (const op of w.openings) {
      const [y0, y1] = [sillOf(op), headOf(op)];
      const [n0, n1] = [w.at - w.t / 2, w.at + w.t / 2];
      const ow = op.to - op.from;
      const add = (o: V3, u: V3, v: V3, a: number, b: number, mat = "wall") => patch(mat, addChart(o, u, v, a, b), 0, 0, a, b);
      if (w.axis === "x") {
        add([op.from, y0, n1], [0, 0, -1], [0, 1, 0], w.t, y1 - y0);
        add([op.to, y0, n0], [0, 0, 1], [0, 1, 0], w.t, y1 - y0);
        add([op.from, y1, n0], [1, 0, 0], [0, 0, 1], ow, w.t);
        if (!op.entry) add([op.from, y0 || 0.002, n1], [1, 0, 0], [0, 0, -1], ow, w.t, y0 ? "wall" : "parquet");
      } else {
        add([n0, y0, op.from], [1, 0, 0], [0, 1, 0], w.t, y1 - y0);
        add([n1, y0, op.to], [-1, 0, 0], [0, 1, 0], w.t, y1 - y0);
        add([n0, y1, op.from], [1, 0, 0], [0, 0, 1], w.t, ow);
        if (!op.entry) add([n0, y0 || 0.002, op.to], [1, 0, 0], [0, 0, -1], w.t, ow, y0 ? "wall" : "parquet");
      }
    }
  }

  // Shelf-pack the charts into a square atlas.
  const order = charts.map((_, i) => i).sort((a, b) => charts[b].th - charts[a].th);
  let size = 256;
  for (;;) {
    let x = 1, y = 1, row = 0, ok = true;
    for (const i of order) {
      const c = charts[i];
      if (x + c.tw + 1 > size) { x = 1; y += row + 2; row = 0; }
      if (y + c.th + 1 > size || c.tw + 2 > size) { ok = false; break; }
      c.px = x; c.py = y;
      x += c.tw + 2;
      row = Math.max(row, c.th);
    }
    if (ok) break;
    size += 128;
  }

  for (const p of patches) {
    let m = meshes.get(p.mat);
    if (!m) meshes.set(p.mat, (m = { position: [], normal: [], uv: [], uv1: [], index: [], chart: [] }));
    const c = charts[p.chart];
    const base = m.position.length / 3;
    for (const [a, b] of [[p.u0, p.v0], [p.u1, p.v0], [p.u1, p.v1], [p.u0, p.v1]]) {
      const pos = [0, 1, 2].map((k) => c.o[k] + c.u[k] * a + c.v[k] * b);
      m.position.push(...pos);
      m.normal.push(...c.n);
      if (Math.abs(c.n[1]) > 0.5) m.uv.push(pos[0], pos[2]);
      else m.uv.push(Math.abs(c.n[0]) > 0.5 ? pos[2] : pos[0], pos[1]);
      m.uv1.push((c.px + 0.5 + (a / c.w) * (c.tw - 1)) / size, (c.py + 0.5 + (b / c.h) * (c.th - 1)) / size);
    }
    m.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    m.chart.push(p.chart, p.chart);
  }
  return { meshes, charts, size };
}
