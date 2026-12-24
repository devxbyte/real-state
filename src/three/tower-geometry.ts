import { BoxGeometry, BufferAttribute, BufferGeometry, ExtrudeGeometry, PlaneGeometry, Shape } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CEILING, PLANS, type PlanId } from "@/data/plans";
import { toWorld, UNITS } from "@/data/tower";
import { getWalls, headOf, sillOf } from "@/geometry/walls";

export type Part = "wall" | "slab" | "frame" | "glass" | "rail" | "screen" | "lantern";
type Bag = Record<Part, BufferGeometry[]>;

function box(list: BufferGeometry[], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, win?: number) {
  const [w, h, d] = [Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)];
  if (w < 1e-3 || h < 1e-3 || d < 1e-3) return;
  const g = new BoxGeometry(w, h, d);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  if (win !== undefined) g.setAttribute("aWin", new BufferAttribute(new Float32Array(g.attributes.position.count).fill(win), 1));
  list.push(g);
}

/** Outline of a balcony from wall to wall, with the two outer corners rounded. */
function balconyOutline(x0: number, zi: number, x1: number, zo: number) {
  const r = 0.75;
  const s = Math.sign(zo - zi);
  const pts: [number, number][] = [[x0, zi]];
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); pts.push([x0 + r - r * Math.cos(a), zo - s * r + s * r * Math.sin(a)]); }
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); pts.push([x1 - r + r * Math.sin(a), zo - s * r + s * r * Math.cos(a)]); }
  pts.push([x1, zi]);
  return pts;
}
function strip(pts: [number, number][], y0: number, y1: number) {
  const g = new BufferGeometry();
  const p: number[] = [], n: number[] = [], uv: number[] = [], ix: number[] = [];
  let run = 0;
  pts.forEach(([x, z], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (i) run += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
    for (const y of [y0, y1]) { p.push(x, y, z); n.push(-(b[1] - a[1]) / l, 0, (b[0] - a[0]) / l); uv.push(run, y); }
    if (i) { const k = i * 2; ix.push(k - 2, k, k - 1, k, k + 1, k - 1); }
  });
  g.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(n), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(ix);
  return g;
}

/** One storey of the tower. Openings come from the same plans the flats are built from. */
export function storeyGeometry(id: PlanId): Partial<Record<Part, BufferGeometry>> {
  const plan = PLANS[id];
  const bag: Bag = { wall: [], slab: [], frame: [], glass: [], rail: [], screen: [], lantern: [] };
  const seen = new Set<string>();
  const places = UNITS.filter((u) => u.plan === id).map((u) => u.place).filter((p) => { const k = JSON.stringify(p); return !seen.has(k) && !!seen.add(k); });
  let win = 0;
  const walls = getWalls(plan);

  for (const place of places) {
    for (const f of plan.facade) {
      for (const w of walls.filter((w) => w.external && w.axis === f.axis && w.at === f.at)) {
        // Outer half of the wall: the flat itself supplies the inner face and reveals.
        const lay = (list: BufferGeometry[], a: number, b: number, y0: number, y1: number, d0: number, d1: number, id?: number) => {
          const [p0, p1] = [w.at + f.out * d0, w.at + f.out * d1];
          const A = f.axis === "x" ? toWorld(place, a, p0) : toWorld(place, p0, a);
          const B = f.axis === "x" ? toWorld(place, b, p1) : toWorld(place, p1, b);
          box(list, A[0], y0, A[1], B[0], y1, B[1], id);
        };
        const g = 0.004;
        let p = w.from;
        for (const o of w.openings) {
          const [y0, y1] = [sillOf(o), headOf(o)];
          lay(bag.wall, p, o.from - g, 0, CEILING + 0.05, 0.02, 0.11);
          if (y0) lay(bag.wall, o.from - g, o.to + g, 0, y0 - g, 0.02, 0.11);
          lay(bag.wall, o.from - g, o.to + g, y1 + g, CEILING + 0.05, 0.02, 0.11);
          p = o.to + g;
          const t = 0.055;
          lay(bag.frame, o.from, o.from + t, y0, y1, -0.03, 0.135);
          lay(bag.frame, o.to - t, o.to, y0, y1, -0.03, 0.135);
          lay(bag.frame, o.from, o.to, y1 - t, y1, -0.03, 0.135);
          lay(bag.frame, o.from, o.to, y0, y0 + (y0 ? t : 0.025), -0.03, 0.135);
          const n = Math.max(1, Math.round((o.to - o.from) / 1.3));
          const half = o.kind === "slider";
          for (let i = 0; i < n; i++) {
            const a = o.from + ((o.to - o.from) / n) * i;
            const b = o.from + ((o.to - o.from) / n) * (i + 1);
            if (i) lay(bag.frame, a - 0.025, a + 0.025, y0, y1, -0.02, 0.07);
            // Leave one leaf of each sliding door open so the balcony is reachable.
            if (!(half && i === Math.floor(n / 2))) lay(bag.glass, a, b, y0, y1, 0.015, 0.03, win);
          }
          win++;
        }
        lay(bag.wall, p, w.to, 0, CEILING + 0.05, 0.02, 0.11);
      }
    }
    for (const b of plan.balconies) {
      const A = toWorld(place, b.x0, b.z0);
      const B = toWorld(place, b.x1, b.z1);
      const [x0, x1] = [Math.min(A[0], B[0]), Math.max(A[0], B[0])];
      const s = Math.sign(B[1] - A[1]);
      const pts = balconyOutline(x0, A[1] + s * 0.3, x1, B[1]);
      const shape = new Shape();
      pts.forEach(([x, z], i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)));
      const slab = new ExtrudeGeometry(shape, { depth: 0.36, bevelEnabled: false });
      slab.rotateX(-Math.PI / 2);
      slab.translate(0, -0.38, 0);
      bag.slab.push(slab);
      const inset = balconyOutline(x0 + 0.06, A[1] + s * 0.12, x1 - 0.06, B[1] - s * 0.06);
      bag.rail.push(strip(inset, 0.06, 1.02));
      for (let i = 1; i < inset.length; i++) {
        const [a, c] = [inset[i - 1], inset[i]];
        const g = new BoxGeometry(Math.hypot(c[0] - a[0], c[1] - a[1]) + 0.01, 0.04, 0.05);
        g.rotateY(-Math.atan2(c[1] - a[1], c[0] - a[0]));
        g.translate((a[0] + c[0]) / 2, 1.04, (a[1] + c[1]) / 2);
        bag.frame.push(g);
      }
    }
  }

  box(bag.slab, -15.75, -0.34, -8.75, 15.75, -0.006, 8.75);
  // Corner piers carry the vertical line of the building.
  for (const x of [-1, 1]) for (const z of [-1, 1]) box(bag.slab, x * 15.42, -0.3, z * 7.75, x * 14.98, 3.01, z * 8.42);
  if (id !== "penthouse") {
    for (const s of [-1, 1]) {
      const screen = new PlaneGeometry(5.84, 2.96);
      if (s < 0) screen.rotateY(Math.PI);
      screen.translate(0, 1.49, s * 8.55);
      const uv = screen.attributes.uv as BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 9, uv.getY(i) * 4.5);
      bag.screen.push(screen);
      box(bag.lantern, -2.92, 0, s * 7.95, 2.92, 2.98, s * 8.02);
      for (const x of [-1, 1]) box(bag.slab, x * 2.92, -0.3, s * 8, x * 3.2, 3.01, s * 9.5);
      box(bag.slab, -2.92, -0.3, s * 8.3, 2.92, 0, s * 8.7);
    }
  }
  const out: Partial<Record<Part, BufferGeometry>> = {};
  for (const [k, list] of Object.entries(bag) as [Part, BufferGeometry[]][]) {
    if (!list.length) continue;
    const flat = list.map((g) => { const n = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(n.attributes)) if (!["position", "normal", "uv", "aWin"].includes(a)) n.deleteAttribute(a); return n; });
    out[k] = mergeGeometries(flat)!;
  }
  return out;
}

/** Dark section-cut faces on top of the walls, as an architect would draw them. */
export function sectionCaps(id: PlanId) {
  const list: BufferGeometry[] = [];
  for (const w of getWalls(PLANS[id])) {
    const [a, b, c, d] = w.axis === "x" ? [w.from, w.at - w.t / 2, w.to, w.at + w.t / 2] : [w.at - w.t / 2, w.from, w.at + w.t / 2, w.to];
    const g = new PlaneGeometry(c - a, d - b);
    g.rotateX(-Math.PI / 2);
    g.translate((a + c) / 2, CEILING + 0.052, (b + d) / 2);
    list.push(g);
  }
  return mergeGeometries(list)!;
}

/** Solid stand-in for walls and roof that only the shadow map sees: thin shells leak sun at their edges. */
export function shadowCaster(id: PlanId) {
  const plan = PLANS[id];
  const list: BufferGeometry[] = [];
  for (const w of getWalls(plan)) {
    const lay = (a: number, b: number, y0: number, y1: number) => (w.axis === "x" ? box(list, a, y0, w.at - w.t / 2 + 0.01, b, y1, w.at + w.t / 2 - 0.01) : box(list, w.at - w.t / 2 + 0.01, y0, a, w.at + w.t / 2 - 0.01, y1, b));
    let p = w.from;
    for (const o of w.openings) {
      lay(p, o.from, 0, CEILING + 0.1);
      lay(o.from, o.to, 0, sillOf(o));
      lay(o.from, o.to, headOf(o), CEILING + 0.1);
      p = o.to;
    }
    lay(p, w.to, 0, CEILING + 0.1);
  }
  box(list, -0.15, CEILING + 0.01, -0.15, plan.width + 0.15, CEILING + 0.3, plan.depth + 0.15);
  for (const b of plan.balconies) box(list, b.x0, CEILING + 0.05, b.z0, b.x1, CEILING + 0.3, b.z1);
  return mergeGeometries(list)!;
}

/** Lift lobby shown between flats when a floor is opened. */
export function coreGeometry(id: PlanId) {
  const floor: BufferGeometry[] = [], shaft: BufferGeometry[] = [], cap: BufferGeometry[] = [], door: BufferGeometry[] = [];
  const z = id === "penthouse" ? [-7.8, -2.1] : [-7.8, 7.8];
  box(floor, -2.9, -0.004, z[0], 2.9, 0.004, z[1]);
  const block = (x0: number, z0: number, x1: number, z1: number) => { box(shaft, x0, 0, z0, x1, CEILING + 0.04, z1); box(cap, x0, CEILING + 0.04, z0, x1, CEILING + 0.052, z1); };
  // Two lifts and a dog-leg stair.
  for (const s of [-1, 1]) {
    const zc = id === "penthouse" ? -5.9 : 0;
    block(s * 2.88, zc - 1.1, s * 1.0, zc + 1.1);
    box(door, s * 1.0, 0, zc - 0.5, s * 0.97, 2.2, zc + 0.5);
  }
  const zs = id === "penthouse" ? -4.4 : -7.4;
  for (let i = 0; i < 9; i++) { box(shaft, -2.6, 0, zs + i * 0.27, -0.1, 0.17 * (i + 1), zs + (i + 1) * 0.27); if (id !== "penthouse") box(shaft, 0.1, 0, zs + i * 0.27, 2.6, 3.05 - 0.17 * i, zs + (i + 1) * 0.27); }
  return { floor: mergeGeometries(floor)!, shaft: mergeGeometries(shaft)!, cap: mergeGeometries(cap)!, door: mergeGeometries(door)! };
}
