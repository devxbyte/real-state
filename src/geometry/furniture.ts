import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Matrix4, PlaneGeometry, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CEILING, type Item, type Plan } from "../data/plans.ts";
import { getWalls } from "./walls.ts";
import { paintUv } from "./palette.ts";
import { bookStack, coved, fitOut, FITTINGS, tableSettings, vaseStem, worktop } from "./fittings.ts";

/** Raw mesh data as produced by scripts/fetch-assets.mjs. */
export interface ModelPart {
  name: string;
  position: number[];
  normal: number[];
  uv: number[];
  index: number[];
}
export interface MeshData {
  position: number[];
  normal: number[];
  uv: number[];
  index: number[];
}

const v = new Vector3();

/** Collects geometry per material, in plan coordinates. */
export class Collector {
  meshes = new Map<string, MeshData>();
  private frame = new Matrix4();

  place(x: number, y: number, z: number, deg = 0) {
    this.frame.makeRotationY((deg * Math.PI) / 180).setPosition(x, y, z);
  }
  private target(mat: string) {
    let m = this.meshes.get(mat);
    if (!m) this.meshes.set(mat, (m = { position: [], normal: [], uv: [], index: [] }));
    return m;
  }
  raw(mat: string, p: MeshData) {
    if (mat[0] === "#") { const [a, b] = paintUv(mat); this.raw("paint", { ...p, uv: Array.from({ length: (p.position.length / 3) * 2 }, (_, i) => (i % 2 ? b : a)) }); return; }
    const m = this.target(mat);
    const base = m.position.length / 3;
    for (let i = 0; i < p.position.length; i += 3) {
      v.set(p.position[i], p.position[i + 1], p.position[i + 2]).applyMatrix4(this.frame);
      m.position.push(v.x, v.y, v.z);
      v.set(p.normal[i], p.normal[i + 1], p.normal[i + 2]).transformDirection(this.frame);
      m.normal.push(v.x, v.y, v.z);
    }
    for (const u of p.uv) m.uv.push(u);
    for (const i of p.index) m.index.push(i + base);
  }
  /** `metric` projects UVs in metres so textures keep their real scale. */
  geo(mat: string, g: BufferGeometry, x = 0, y = 0, z = 0, metric = true) {
    g.translate(x, y, z);
    const position = Array.from(g.attributes.position.array);
    const normal = Array.from(g.attributes.normal.array);
    const uv: number[] = metric ? [] : Array.from(g.attributes.uv.array);
    if (metric) {
      for (let i = 0; i < position.length; i += 3) {
        const [nx, ny, nz] = [Math.abs(normal[i]), Math.abs(normal[i + 1]), Math.abs(normal[i + 2])];
        if (ny >= nx && ny >= nz) uv.push(position[i], position[i + 2]);
        else if (nx > nz) uv.push(position[i + 2], position[i + 1]);
        else uv.push(position[i], position[i + 1]);
      }
    }
    const index = g.index ? Array.from(g.index.array) : position.slice(0, position.length / 3).map((_, i) => i);
    this.raw(mat, { position, normal, uv, index });
  }
  /** Hard-edged box, tessellated so per-vertex light has somewhere to live. */
  box(mat: string, w: number, h: number, d: number, x: number, y: number, z: number) {
    const s = (n: number) => Math.max(1, Math.min(8, Math.round(n / 0.3)));
    this.geo(mat, new BoxGeometry(w, h, d, s(w), s(h), s(d)), x, y + h / 2, z);
  }
  /** Upholstery and anything soft. */
  soft(mat: string, w: number, h: number, d: number, x: number, y: number, z: number, r = 0.05, seg = 3) {
    const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
    g.deleteAttribute("uv");
    this.geo(mat, mergeVertices(g, 1e-4), x, y + h / 2, z);
  }
  /** Bedding: a finely divided soft box whose surface is creased. */
  cloth(mat: string, w: number, h: number, d: number, x: number, y: number, z: number, r = 0.06, amp = 0.012, cell = 0.075) {
    const n = (s: number) => Math.max(3, Math.round(s / cell));
    const g = mergeVertices(strip(new BoxGeometry(w, h, d, n(w), Math.max(3, Math.round(h / 0.05)), n(d))), 1e-4);
    const p = g.attributes.position;
    const [a, b, c] = [w / 2 - r, Math.max(0, h / 2 - r), d / 2 - r];
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p as never, i);
      core.set(clamp(v.x, a), clamp(v.y, b), clamp(v.z, c));
      v.sub(core);
      const l = v.length() || 1;
      // Creases follow the bed, not the piece, so layers never cut through each other.
      const [fx, fz] = [core.x + x, core.z + z];
      const fold = Math.sin(fx * 7 + Math.sin(fz * 5) * 1.7) * 0.5 + Math.sin(fz * 11 + fx * 6 + Math.sin(fx * 13) * 1.2) * 0.35 + Math.sin((fx - fz) * 19) * 0.2;
      v.multiplyScalar((r + (v.y > -r * 0.5 ? fold * amp : 0)) / l).add(core);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    this.geo(mat, g, x, y + h / 2, z);
  }
  /** Scatter cushion: full in the middle, pinched along the seam, leaning back by `tilt`. */
  pillow(mat: string, w: number, h: number, t: number, x: number, y: number, z: number, tilt = 0.22, turn = 0) {
    const N = 11;
    const position: number[] = [], index: number[] = [];
    for (const s of [1, -1]) {
      const base = position.length / 3;
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const u = Math.sin(((i / N) * 2 - 1) * Math.PI / 2), q = Math.sin(((j / N) * 2 - 1) * Math.PI / 2);
        const bulge = Math.pow(Math.max(0, (1 - u * u) * (1 - q * q)), 0.4);
        const crease = 1 + 0.05 * Math.sin(u * 9 + q * 4 + x * 20) * bulge;
        position.push((w / 2) * u * (1 - 0.08 * (1 - q * q)), (h / 2) * q * (1 - 0.08 * (1 - u * u)), s * (t / 2) * bulge * crease);
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const a = base + j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
        if (s > 0) index.push(a, b, d, a, d, c); else index.push(a, d, b, a, c, d);
      }
    }
    let g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(position, 3));
    g.setIndex(index);
    g = mergeVertices(g, 1e-4);
    g.computeVertexNormals();
    g.rotateX(-tilt);
    g.rotateY(turn);
    this.geo(mat, g, x, y + h / 2, z);
  }
  /** Upholstered roll with an oval section, swept along a floor path and closed with round ends. */
  roll(mat: string, path: [number, number][], y0: number, height: number, thick: number, lean = 0) {
    const N = 16;
    const position: number[] = [], index: number[] = [];
    const cap = 5, last = path.length - 1;
    const rings: [number, number, number, number, number][] = [];
    const dir = (i: number) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(last, i + 1)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const end = (i: number, s: number) => { const [dx, dz] = dir(i); for (let k = 0; k <= cap; k++) { const t = (s < 0 ? k : cap - k) / cap; const o = Math.cos((t * Math.PI) / 2) * thick * 0.5 * s; rings.push([path[i][0] + dx * o, path[i][1] + dz * o, dx, dz, Math.max(0.02, Math.sin((t * Math.PI) / 2))]); } };
    end(0, -1);
    for (let i = 1; i < last; i++) rings.push([...path[i], ...(dir(i) as [number, number]), 1]);
    end(last, 1);
    rings.forEach(([x, z, dx, dz, k]) => {
      for (let j = 0; j < N; j++) {
        const a = (j / N) * Math.PI * 2;
        const e = (c: number) => Math.sign(c) * Math.pow(Math.abs(c), 0.62);
        const side = (e(Math.cos(a)) * thick * k) / 2, up = (e(Math.sin(a)) * height * (0.5 + 0.5 * k)) / 2;
        const out = side + lean * (up / height + 0.5);
        position.push(x - dz * out, y0 + height / 2 + up, z + dx * out);
      }
    });
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < N; j++) { const a = i * N + j, b = i * N + ((j + 1) % N), c = a + N, d = b + N; index.push(a, d, b, a, c, d); }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(position, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    this.geo(mat, g);
  }
  /** Timber slats over a dark backing. */
  slats(w: number, h: number, x: number, y: number, z: number) {
    this.box("black", w, h, 0.012, x, y, z);
    const n = Math.round(w / 0.055);
    for (let k = 0; k < n; k++) this.geo("oak", new BoxGeometry(0.034, h, 0.026, 1, 5, 1), x - w / 2 + (w / n) * (k + 0.5), y + h / 2, z + 0.019);
  }
  cyl(mat: string, rt: number, rb: number, h: number, x: number, y: number, z: number, seg = 16) {
    this.geo(mat, new CylinderGeometry(rt, rb, h, seg), x, y + h / 2, z, false);
  }
}

const core = new Vector3();
const clamp = (n: number, m: number) => Math.max(-m, Math.min(m, n));
const strip = (g: BufferGeometry) => { g.deleteAttribute("uv"); g.deleteAttribute("normal"); return g; };
/** Horseshoe path: along one arm, round the back, along the other. */
function horseshoe(w: number, d: number, r: number, arm: number): [number, number][] {
  const out: [number, number][] = [];
  const [hx, zb] = [w / 2, -d / 2];
  for (let i = 0; i < 4; i++) out.push([hx, arm + ((zb + r - arm) * i) / 4]);
  for (let i = 0; i <= 7; i++) { const a = (i / 7) * (Math.PI / 2); out.push([hx - r + Math.cos(a) * r, zb + r - Math.sin(a) * r]); }
  const n = Math.max(1, Math.round((w - 2 * r) / 0.25));
  for (let i = 1; i < n; i++) out.push([hx - r - ((w - 2 * r) * i) / n, zb]);
  for (let i = 0; i <= 7; i++) { const a = (i / 7) * (Math.PI / 2); out.push([-hx + r - Math.sin(a) * r, zb + r - Math.cos(a) * r]); }
  for (let i = 3; i >= 0; i--) out.push([-hx, arm + ((zb + r - arm) * i) / 4]);
  return out;
}

type Build = (c: Collector, i: Item) => void;

const handles = (c: Collector, n: number, w: number, y: number, h: number, z: number) => {
  for (let k = 0; k < n; k++) c.box("brass", 0.012, h, 0.02, -w / 2 + (w / n) * (k + (k % 2 ? 0.08 : 0.92)), y, z);
};

const KINDS: Record<string, Build> = {
  sofa(c, { w = 2.2, c: tone = "linen" }) {
    const m = `fabric-${tone}`;
    const seats = w > 2.6 ? 3 : 2;
    const inner = w - 0.5;
    c.soft("black", w - 0.24, 0.07, 0.74, 0, 0, 0, 0.03, 2);
    // Kept inside the rounded back, or its square corners show through.
    c.cloth(m, w - 0.34, 0.24, 0.82, 0, 0.06, 0.05, 0.1, 0.003, 0.12);
    c.roll(m, horseshoe(w - 0.24, 0.72, 0.24, 0.32), 0.1, 0.6, 0.25, -0.04);
    for (let k = 0; k < seats; k++) {
      const sw = inner / seats;
      const x = -inner / 2 + sw * (k + 0.5);
      c.cloth(m, sw + 0.004, 0.2, 0.76, x, 0.27, 0.09, 0.085, 0.007);
      c.pillow(m, sw - 0.02, 0.5, 0.26, x, 0.42, -0.16, 0.24);
    }
    const accents = tone === "indigo" ? ["fabric-linen", "fabric-marigold"] : ["print", "fabric-indigo"];
    c.pillow(accents[0], 0.48, 0.46, 0.19, -inner / 2 + 0.22, 0.44, 0.02, 0.34, 0.35);
    c.pillow(accents[1], 0.44, 0.42, 0.17, inner / 2 - 0.2, 0.44, 0.03, 0.36, -0.4);
  },
  tub(c) {
    c.cyl("walnut", 0.27, 0.24, 0.06, 0, 0, 0, 28);
    c.cloth("fabric-linen", 0.6, 0.26, 0.64, 0, 0.07, 0.06, 0.12, 0.003, 0.1);
    c.roll("fabric-linen", horseshoe(0.66, 0.62, 0.3, 0.2), 0.1, 0.6, 0.18, -0.03);
    c.cloth("fabric-linen", 0.52, 0.16, 0.56, 0, 0.3, 0.07, 0.075, 0.005);
    c.pillow("fabric-marigold", 0.4, 0.3, 0.14, 0, 0.43, -0.12, 0.3);
  },
  bed(c, { w = 1.8, c: tone = "indigo" }) {
    const L = 2.08;
    c.soft("walnut", w + 0.12, 0.2, L + 0.06, 0, 0.08, 0, 0.02, 1);
    // Channelled headboard.
    const n = Math.round((w + 0.7) / 0.17), cw = (w + 0.7) / n;
    c.box("walnut", w + 0.72, 1.12, 0.04, 0, 0.02, -L / 2 - 0.09);
    for (let k = 0; k < n; k++) c.soft("fabric-linen", cw - 0.004, 1.08, 0.1, -(w + 0.7) / 2 + cw * (k + 0.5), 0.04, -L / 2 - 0.035, 0.048, 2);
    c.cloth("sheet", w, 0.27, L, 0, 0.26, 0, 0.07, 0.003, 0.16);
    // Duvet turned back at the pillows, then a throw across the foot.
    c.cloth("sheet", w + 0.16, 0.24, L * 0.68, 0, 0.35, L * 0.175, 0.085, 0.022, 0.06);
    c.cloth("sheet", w + 0.17, 0.09, 0.32, 0, 0.555, -L * 0.13, 0.043, 0.012, 0.06);
    c.cloth(`fabric-${tone}`, w + 0.21, 0.3, 0.6, 0, 0.335, L * 0.3, 0.09, 0.02, 0.06);
    const pw = w / 2 - 0.03;
    for (const s of [-1, 1]) {
      c.pillow("sheet", pw, 0.52, 0.24, (s * w) / 4, 0.5, -L / 2 + 0.2, 0.42);
      c.pillow("sheet", pw * 0.94, 0.48, 0.22, (s * w) / 4.1, 0.5, -L / 2 + 0.37, 0.55);
      c.pillow(`fabric-${tone}`, 0.48, 0.44, 0.18, s * 0.25, 0.52, -L / 2 + 0.53, 0.55, s * -0.12);
    }
  },
  nightstand(c) {
    c.soft("walnut", 0.46, 0.4, 0.38, 0, 0.1, 0, 0.012, 1);
    c.box("brass", 0.14, 0.012, 0.012, 0, 0.3, 0.195);
    c.cyl("ceramic", 0.05, 0.075, 0.2, 0.08, 0.5, -0.05);
    c.cyl("shade", 0.1, 0.14, 0.2, 0.08, 0.72, -0.05, 20);
    bookStack(c, -0.1, 0.5, 0.05, 2, 0.4);
    c.soft("#101113", 0.07, 0.008, 0.145, 0.06, 0.5, 0.11, 0.003, 1);
  },
  wardrobe(c, { w = 2 }) {
    const h = 2.5;
    const n = Math.max(2, Math.round(w / 0.5));
    c.box("lacquer", w, h, 0.56, 0, 0.06, 0);
    c.box("black", w - 0.04, 0.06, 0.5, 0, 0, 0);
    for (let k = 0; k < n; k++) c.box("lacquer", w / n - 0.008, h - 0.02, 0.022, -w / 2 + (w / n) * (k + 0.5), 0.07, 0.291);
    handles(c, n, w, 0.95, 0.5, 0.312);
  },
  counterBase(c, { w = 2 }) {
    const n = Math.max(2, Math.round(w / 0.55));
    c.box("black", w - 0.02, 0.1, 0.5, 0, 0, -0.03);
    c.box("lacquer-deep", w, 0.76, 0.56, 0, 0.1, -0.02);
    for (let k = 0; k < n; k++) c.box("lacquer-deep", w / n - 0.008, 0.74, 0.02, -w / 2 + (w / n) * (k + 0.5), 0.11, 0.27);
    for (let k = 0; k < n; k++) c.box("brass", 0.16, 0.012, 0.02, -w / 2 + (w / n) * (k + 0.5), 0.78, 0.288);
    c.box("marble-slab", w + 0.02, 0.04, 0.62, 0, 0.862, 0);
  },
  counter(c, i) {
    KINDS.counterBase(c, i);
    const w = i.w ?? 2;
    c.box("marble-slab", w, 0.6, 0.02, 0, 0.9, -0.29);
    worktop(c, w);
    for (const [a, b] of [[-w / 2, w * 0.2 - 0.32], [w * 0.2 + 0.32, w / 2]]) {
      if (b - a < 0.15) continue;
      const m = Math.max(1, Math.round((b - a) / 0.5)), mid = (a + b) / 2;
      c.box("oak", b - a, 0.9, 0.32, mid, 1.52, -0.14);
      for (let k = 0; k < m; k++) { c.box("oak", (b - a) / m - 0.008, 0.9, 0.018, a + ((b - a) / m) * (k + 0.5), 1.52, 0.028); c.box("brass", 0.1, 0.01, 0.016, a + ((b - a) / m) * (k + 0.5), 1.54, 0.042); }
      c.box("glow", b - a - 0.06, 0.008, 0.02, mid, 1.508, -0.02);
    }
    c.box("black", 0.6, 0.012, 0.48, w * 0.2, 0.9, 0.01);
    c.box("steel", 0.55, 0.01, 0.4, -w * 0.25, 0.897, 0.02);
    c.cyl("steel", 0.012, 0.012, 0.3, -w * 0.25, 0.9, -0.22, 8);
    c.box("steel", 0.02, 0.02, 0.2, -w * 0.25, 1.19, -0.13);
  },
  island(c, { w = 3 }) {
    c.box("lacquer-deep", w - 0.12, 0.86, 0.66, 0, 0, 0);
    c.box("marble-slab", w, 0.05, 1.05, 0, 0.86, 0.12);
    for (const s of [-1, 1]) c.box("marble-slab", 0.05, 0.86, 1.05, s * (w / 2 - 0.025), 0, 0.12);

  },
  stool(c) {
    c.cloth("fabric-linen", 0.42, 0.1, 0.38, 0, 0.6, 0.01, 0.048, 0.002, 0.09);
    c.roll("fabric-linen", horseshoe(0.38, 0.34, 0.17, 0), 0.69, 0.18, 0.055, -0.01);
    for (const x of [-1, 1]) for (const z of [-1, 1]) c.cyl("walnut", 0.015, 0.012, 0.62, x * 0.15, 0, z * 0.14, 8);
    for (const z of [-1, 1]) c.box("brass", 0.3, 0.016, 0.016, 0, 0.22, z * 0.14);
  },
  fridge(c) {
    c.soft("steel", 0.74, 1.95, 0.68, 0, 0.02, 0, 0.012, 1);
    c.box("black", 0.006, 1.88, 0.004, 0, 0.05, 0.34);
    for (const s of [-1, 1]) c.box("black", 0.02, 0.7, 0.03, s * 0.04, 0.75, 0.355);
    c.box("#101113", 0.15, 0.24, 0.006, -0.2, 1.12, 0.342); c.box("glow", 0.06, 0.012, 0.004, -0.2, 1.31, 0.346);
    for (const [x, y, t] of [[0.18, 1.5, "#e3b23c"], [0.26, 1.44, "#a8322b"], [0.2, 1.36, "#efe3cd"]] as const) c.box(t, 0.055, 0.07, 0.004, x, y, 0.342);
  },
  diningTable(c, { w = 1.8, d = 0.95 }) {
    c.soft("marble-slab", w, 0.035, d, 0, 0.72, 0, 0.016, 2);
    for (const s of [-1, 1]) {
      c.cyl("walnut", 0.17, 0.23, 0.72, s * (w / 2 - 0.42), 0, 0, 32);
    }
    tableSettings(c, w, 0.755);
  },
  chair(c) {
    c.cloth("fabric-linen", 0.5, 0.1, 0.47, 0, 0.4, 0.02, 0.048, 0.003, 0.09);
    c.roll("fabric-linen", horseshoe(0.47, 0.44, 0.2, 0.02), 0.52, 0.27, 0.065, -0.02);
    for (const x of [-1, 1]) {
      c.cyl("walnut", 0.017, 0.012, 0.6, x * 0.19, 0, -0.17, 10);
      c.cyl("walnut", 0.017, 0.012, 0.6, x * 0.23, 0, 0.04, 10);
      c.cyl("walnut", 0.017, 0.012, 0.42, x * 0.19, 0, 0.2, 10);
    }
  },
  desk(c, { w = 1.6 }) {
    // Faces the wall: r = 180 puts the working edge towards the room.
    c.soft("oak", w, 0.035, 0.68, 0, 0.715, 0, 0.01, 1);
    c.box("lacquer", 0.42, 0.5, 0.56, w / 2 - 0.26, 0.2, 0);
    for (const x of [-1, 1]) for (const z of [-1, 1]) c.box("black", 0.025, 0.715, 0.025, x * (w / 2 - 0.04), 0, z * 0.29);
    // Monitor, keyboard and the usual clutter. The wall is on the far (+z) side.
    c.soft("#101113", 0.62, 0.37, 0.022, 0, 0.86, 0.2, 0.008, 1);
    c.geo("screen", new PlaneGeometry(0.6, 0.35).rotateY(Math.PI), 0, 1.045, 0.188, false);
    c.box("steel", 0.05, 0.16, 0.02, 0, 0.75, 0.22); c.box("steel", 0.2, 0.01, 0.15, 0, 0.75, 0.21);
    c.soft("#dcd9d2", 0.36, 0.014, 0.12, 0, 0.75, -0.1, 0.005, 1); c.soft("#dcd9d2", 0.055, 0.02, 0.09, -0.26, 0.75, -0.1, 0.009, 1);
    c.cyl("ceramic", 0.036, 0.032, 0.085, w * 0.24, 0.75, -0.05);
    c.cyl("#23564b", 0.036, 0.036, 0.1, w * 0.36, 0.75, 0.2); for (let k = 0; k < 4; k++) c.cyl(["#a8322b", "#1f2f4d", "#e3b23c", "#101113"][k], 0.004, 0.004, 0.16, w * 0.36 + (k - 1.5) * 0.012, 0.76, 0.2 + (k % 2) * 0.012, 6);
  },
  shelf(c, { w = 1.8 }) {
    const h = 2.2;
    const n = Math.round(w / 0.6);
    for (let k = 0; k <= n; k++) c.box("walnut", 0.025, h, 0.32, -w / 2 + (w / n) * k, 0, 0);
    for (let s = 0; s < 6; s++) c.box("walnut", w, 0.025, 0.32, 0, 0.06 + s * 0.42, 0);
    c.box("walnut", w, h, 0.012, 0, 0, -0.155);
    const tones = ["fabric-indigo", "fabric-linen", "fabric-marigold", "sheet", "lacquer-deep", "oak"];
    let q = 7;
    const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647);
    for (let s = 0; s < 5; s++)
      for (let k = 0; k < n; k++) {
        if (rnd() < 0.28) {
          c.cyl("ceramic", 0.05, 0.08, 0.2, -w / 2 + (w / n) * (k + 0.5), 0.085 + s * 0.42, 0);
          continue;
        }
        let x = -w / 2 + (w / n) * k + 0.03;
        const end = x + (w / n) * (0.45 + rnd() * 0.45);
        while (x < end) {
          const t = 0.02 + rnd() * 0.028;
          c.geo(tones[Math.floor(rnd() * tones.length)], new BoxGeometry(t - 0.002, 0.2 + rnd() * 0.11, 0.2), x + t / 2, 0.085 + s * 0.42 + 0.13, 0.02);
          x += t;
        }
      }
  },
  console(c, { w = 1.2 }) {
    c.soft("walnut", w, 0.2, 0.34, 0, 0.62, 0, 0.012, 1);
    for (const x of [-1, 1]) for (const z of [-1, 1]) c.box("brass", 0.02, 0.62, 0.02, x * (w / 2 - 0.05), 0, z * 0.13);
    c.cyl("ceramic", 0.03, 0.09, 0.26, -w * 0.28, 0.82, 0);
    c.cyl("brass", 0.12, 0.08, 0.05, w * 0.22, 0.82, 0);
    vaseStem(c, -w * 0.08, 0.82, 0.02);
    for (let k = 0; k < 3; k++) c.box("brass", 0.03, 0.005, 0.012, w * 0.22 + (k - 1) * 0.03, 0.87, 0.01 * k);
  },
  mirror(c, { w = 0.8, h = 1.1 }) {
    c.box("brass", w + 0.04, h + 0.04, 0.02, 0, -h / 2 - 0.02, 0.01);
    c.box("mirror", w, h, 0.01, 0, -h / 2, 0.022);
  },
  tv(c, { w = 1.45 }) {
    const h = w * 0.5625;
    c.slats(w + 0.9, CEILING - 0.03, 0, -(1.4) + 0.02, 0);
    c.box("black", w, h, 0.04, 0, -h / 2, 0.045);
    c.geo("screen", new PlaneGeometry(w - 0.02, h - 0.02), 0, 0, 0.067, false);
  },
  art(c, { w = 1, h = 1, c: id = "art1" }) {
    c.box("walnut", w, h, 0.035, 0, -h / 2, 0.01);
    c.geo(id, new PlaneGeometry(w - 0.05, h - 0.05, 3, 3), 0, 0, 0.03, false);
  },
  rug(c, { w = 2, d = 3 }) {
    const g = new BoxGeometry(w, 0.024, d, 14, 1, 14);
    c.geo("rug", g, 0, 0.012, 0);
  },
  vanity(c, { w = 1.2 }) {
    c.box("oak", w, 0.42, 0.48, 0, 0.38, 0);
    c.box("marble-slab", w + 0.02, 0.03, 0.5, 0, 0.8, 0);
    c.soft("ceramic", 0.5, 0.12, 0.36, 0, 0.83, 0.02, 0.05);
    c.box("brass", 0.025, 0.24, 0.025, 0, 0.83, -0.2);
    c.box("brass", 0.02, 0.02, 0.14, 0, 1.05, -0.14);
    c.box("mirror", w * 0.9, 0.95, 0.015, 0, 1.15, -0.235);
    c.box("glow", w * 0.86, 0.012, 0.02, 0, 2.11, -0.23);
    c.cyl("#23564b", 0.03, 0.03, 0.13, w * 0.36, 0.83, -0.1); c.cyl("brass", 0.008, 0.008, 0.04, w * 0.36, 0.96, -0.1, 8);
    c.cyl("#c98f86", 0.026, 0.026, 0.1, w * 0.36, 0.83, 0.02);
    c.cyl("ceramic", 0.034, 0.03, 0.09, -w * 0.38, 0.83, -0.12); c.cyl("#2f5f86", 0.004, 0.004, 0.17, -w * 0.38, 0.84, -0.12, 6); c.cyl("#d9822b", 0.004, 0.004, 0.16, -w * 0.38 + 0.014, 0.84, -0.11, 6);
    c.cloth("sheet", 0.2, 0.06, 0.16, -w * 0.38, 0.83, 0.08, 0.025, 0.003, 0.05);
  },
  wc(c) {
    c.soft("ceramic", 0.36, 0.3, 0.52, 0, 0.12, 0.04, 0.12, 4);
    c.soft("ceramic", 0.37, 0.035, 0.5, 0, 0.42, 0.05, 0.016, 2);
    c.box("lacquer", 0.6, 1.15, 0.14, 0, 0, -0.27);
    c.box("steel", 0.22, 0.14, 0.01, 0, 0.9, -0.195);
    c.geo("sheet", new CylinderGeometry(0.052, 0.052, 0.1, 18).rotateZ(Math.PI / 2), 0.38, 0.72, -0.2); c.box("brass", 0.13, 0.01, 0.01, 0.38, 0.72, -0.2);
    c.cyl("steel", 0.012, 0.016, 0.12, -0.24, 0.55, -0.17, 10);
  },
  shower(c, { w = 1, d = 1 }) {
    c.box("stone", w, 0.03, d, 0, 0, 0);
    c.box("showerglass", w, 2, 0.012, 0, 0.03, d / 2);
    c.box("brass", 0.02, 1.1, 0.02, 0, 1, -d / 2 + 0.05);
    c.box("brass", 0.02, 0.02, 0.32, 0, 2.1, -d / 2 + 0.2);
    c.cyl("brass", 0.11, 0.11, 0.015, 0, 2.08, -d / 2 + 0.36, 20);
  },
  bathtub(c, { w = 1.6 }) {
    // Rim, walls and floor, so it reads as a vessel from above.
    c.soft("ceramic", w, 0.56, 0.1, 0, 0, 0.35, 0.045);
    c.soft("ceramic", w, 0.56, 0.1, 0, 0, -0.35, 0.045);
    for (const s of [-1, 1]) c.soft("ceramic", 0.1, 0.56, 0.78, s * (w / 2 - 0.05), 0, 0, 0.045);
    c.box("ceramic", w - 0.1, 0.12, 0.66, 0, 0.02, 0);
  },
  planter(c, { w = 1.2 }) {
    c.soft("stone", w, 0.42, 0.36, 0, 0, 0, 0.02, 1);
    let q = 11;
    const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647);
    const n = Math.round(w * 34);
    for (let k = 0; k < n; k++) {
      const h = 0.35 + rnd() * 0.45;
      const g = new PlaneGeometry(0.05, h, 1, 3);
      const p = g.attributes.position;
      const lean = (rnd() - 0.5) * 0.5;
      for (let i = 0; i < p.count; i++) {
        const t = p.getY(i) / h + 0.5;
        p.setX(i, p.getX(i) * (1 - t * 0.85));
        p.setZ(i, lean * t * t);
        p.setY(i, t * h);
      }
      g.computeVertexNormals();
      g.rotateY(rnd() * Math.PI * 2);
      c.geo("leaf", g, (rnd() - 0.5) * (w - 0.1), 0.4, (rnd() - 0.5) * 0.26, false);
    }
  },
};
/** Models whose origin hangs from the ceiling rather than sitting on the floor. */
const PENDANT_TOP = 1.17;

function curtains(c: Collector, plan: Plan) {
  for (const o of plan.openings) {
    if (o.kind !== "slider" && !(o.kind === "window" && (o.sill ?? 0) < 1)) continue;
    const inward = plan.facade.find((f) => f.axis === o.axis && f.at === o.at)?.out ?? 1;
    const w = 0.5;
    const mid = (o.from + o.to) / 2, inside = o.at - inward * 0.4;
    const room = plan.rooms.find((q) => (o.axis === "x" ? mid > q.x0 && mid < q.x1 && inside > q.z0 && inside < q.z1 : inside > q.x0 && inside < q.x1 && mid > q.z0 && mid < q.z1));
    const H = room && coved(room) ? CEILING - 0.14 : CEILING - 0.05;
    if (o.axis === "x") c.place(mid, 0, o.at - inward * 0.22, 0); else c.place(o.at - inward * 0.22, 0, mid, 90);
    c.box("brass", o.to - o.from + 0.35, 0.018, 0.018, 0, H, 0);
    for (const [end, s] of [[o.from, 1], [o.to, -1]] as const) {
      const g = new PlaneGeometry(w, H - 0.02, 26, 8);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / w) * Math.PI * 9 + Math.sin(p.getY(i) * 1.7) * 0.35) * (0.03 - p.getY(i) * 0.006));
      g.computeVertexNormals();
      const along = end + s * (w / 2 - 0.12);
      const across = o.at - inward * 0.22;
      if (o.axis === "x") c.place(along, 0, across, 0);
      else c.place(across, 0, along, 90);
      c.geo("curtain", g, 0, (H - 0.02) / 2 + 0.02, 0);
    }
  }
}

/** Painted boards where dry-room walls meet the floor. */
function skirting(c: Collector, plan: Plan) {
  for (const w of getWalls(plan)) for (const side of [-1, 1]) {
    const across = w.at + side * (w.t / 2 + 0.007);
    const gaps = w.openings.filter((o) => o.kind !== "window");
    const cuts = [w.from, w.to, ...gaps.flatMap((o) => [o.from - 0.01, o.to + 0.01]), ...plan.rooms.flatMap((r) => (w.axis === "x" ? [r.x0, r.x1] : [r.z0, r.z1]))].filter((p) => p >= w.from && p <= w.to).sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      const [a, b] = [cuts[i], cuts[i + 1]], m = (a + b) / 2;
      if (b - a < 0.05 || gaps.some((o) => m > o.from - 0.01 && m < o.to + 0.01)) continue;
      const [px, pz] = w.axis === "x" ? [m, across] : [across, m];
      const r = plan.rooms.find((q) => px > q.x0 && px < q.x1 && pz > q.z0 && pz < q.z1);
      if (!r || r.kind === "bath" || r.kind === "core") continue;
      c.place(px, 0, pz, w.axis === "x" ? 0 : 90);
      c.box("trim", b - a, 0.09, 0.014, 0, 0, 0);
    }
  }
}

function doorLeaves(c: Collector, plan: Plan) {
  for (const o of plan.openings) {
    if (o.kind !== "door") continue;
    const w = o.to - o.from;
    const swing = o.swing ?? 1;
    const hinge = o.hinge === "to" ? o.to : o.from;
    const mat = o.entry ? "walnut" : "lacquer";
    if (o.entry) {
      // The front door stays shut; the walk begins inside.
      if (o.axis === "x") c.place(o.from + w / 2, 0, o.at, 0);
      else c.place(o.at, 0, o.from + w / 2, 90);
      c.box("walnut", w, 2.15, 0.05, 0, 0, 0);
      c.box("brass", 0.03, 0.5, 0.09, w / 2 - 0.12, 0.85, 0);
      continue;
    }
    const inset = hinge === o.from ? 0.03 : -0.03;
    if (o.axis === "x") c.place(hinge + inset, 0, o.at + swing * (w / 2 + 0.05), 90);
    else c.place(o.at + swing * (w / 2 + 0.05), 0, hinge + inset, 0);
    c.box(mat, w - 0.03, 2.12, 0.04, 0, 0.01, 0);
    const free = (o.axis === "x" ? -swing : swing) * (w / 2 - 0.08);
    c.box("brass", 0.1, 0.018, 0.1, free, 1, 0);
  }
}

/** Scanned objects that arrive larger or smaller than wanted. */
const SCALE: Record<string, number> = { tea: 0.48, laptop: 0.55, vaseBrass: 0.6, basket: 1.25, elephant: 1.3, chess: 0.75 };

export function buildFurniture(plan: Plan, models: Record<string, ModelPart[]>) {
  const c = new Collector();
  for (const i of plan.items) {
    const y = i.y ?? 0;
    const model = models[i.k];
    if (i.k === "pendant") c.place(i.x, CEILING - PENDANT_TOP, i.z);
    else c.place(i.x, y, i.z, i.r ?? 0);
    // Pendants are hung a little smaller than modelled, clear of head height.
    if (model && i.k === "pendant") for (const part of model) c.raw(part.name, { ...part, position: part.position.map((p, n) => (n % 3 === 1 ? PENDANT_TOP - (PENDANT_TOP - p) * 0.66 : p * 0.66)) });
    else if (model) for (const part of model) c.raw(part.name, SCALE[i.k] ? { ...part, position: part.position.map((p) => p * SCALE[i.k]) } : part);
    else if (KINDS[i.k]) KINDS[i.k](c, i);
    else if (FITTINGS[i.k]) FITTINGS[i.k](c, i);
    else throw new Error(`Unknown furniture: ${i.k}`);
  }
  // Lit bulbs in the pendants, fruit in the bowls.
  for (const i of plan.items) {
    if (i.k === "pendant") { c.place(i.x, 0, i.z); c.cyl("glow", 0.045, 0.06, 0.05, 0, CEILING - PENDANT_TOP + 0.565, 0, 16); }
    if (i.k === "bowl") for (const [k, dx, dz, dy] of [["apple", 0.05, 0.03, 0.03], ["pomegranate", -0.06, 0.02, 0.03], ["apple", 0, -0.07, 0.03], ["apple", -0.01, 0.0, 0.085]] as const) {
      c.place(i.x + dx, (i.y ?? 0) + dy, i.z + dz, dx * 900);
      for (const part of models[k] ?? []) c.raw(part.name, { ...part, position: part.position.map((p) => p * 0.8) });
    }
  }
  curtains(c, plan);
  fitOut(c, plan);
  skirting(c, plan);
  doorLeaves(c, plan);
  return c.meshes;
}

/** Recessed ceiling downlights, laid out on a grid per room. */
export function downlights(plan: Plan): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const r of plan.rooms) {
    if (r.kind === "core") continue;
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    const nx = Math.max(1, Math.round(w / 2.3));
    const nz = Math.max(1, Math.round(d / 2.3));
    for (let a = 0; a < nx; a++)
      for (let b = 0; b < nz; b++) {
        const m = 0.6;
        const px = nx === 1 ? 0.5 : (m + ((w - 2 * m) * a) / (nx - 1)) / w;
        const pz = nz === 1 ? 0.5 : (m + ((d - 2 * m) * b) / (nz - 1)) / d;
        out.push([r.x0 + px * w, CEILING - 0.004, r.z0 + pz * d]);
      }
  }
  return out;
}
