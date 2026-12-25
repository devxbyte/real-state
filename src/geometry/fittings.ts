import { BoxGeometry, CylinderGeometry, PlaneGeometry, SphereGeometry, TorusGeometry } from "three";
import { CEILING, type Item, type Plan, type Room } from "../data/plans.ts";
import type { Collector } from "./furniture.ts";
import { headOf, getWalls } from "./walls.ts";

/* Everything that makes a finished flat look lived in: fittings, appliances and small objects. */

const WHITE = "#f4f3ef", PEARL = "#dcd9d2", GREY = "#b9bab8", IRON = "#6f7274", COAL = "#2b2d30", INK = "#101113";
type Build = (c: Collector, i: Item) => void;

export function bookStack(c: Collector, x: number, y: number, z: number, n = 3, turn = 0.2) {
  const tones = ["#23564b", "#efe3cd", "#b5532f", "#1f2f4d", "#c98f86"];
  let h = y;
  for (let k = 0; k < n; k++) {
    const t = 0.022 + (k % 2) * 0.012, w = 0.24 - k * 0.022;
    const g = new BoxGeometry(w, t, w * 0.74); g.rotateY(turn * (k - 1));
    c.geo(tones[(k + n) % 5], g, x, h + t / 2, z);
    h += t;
  }
  return h;
}
const bottle = (c: Collector, tone: string, x: number, y: number, z: number, r = 0.028, h = 0.15) => {
  c.cyl(tone, r, r, h, x, y, z, 12);
  c.cyl("brass", r * 0.35, r * 0.35, 0.03, x, y + h, z, 8);
};
export function vaseStem(c: Collector, x: number, y: number, z: number) {
  c.cyl("ceramic", 0.028, 0.06, 0.2, x, y, z, 18);
  for (let k = 0; k < 7; k++) {
    const g = new CylinderGeometry(0.002, 0.003, 0.34, 4); g.translate(0, 0.17, 0); g.rotateZ((k - 3) * 0.13); g.rotateY(k * 1.3);
    c.geo("#7a5236", g, x, y + 0.17, z);
    const b = new SphereGeometry(0.022, 7, 5); const a = (k - 3) * 0.13;
    c.geo("#efe3cd", b, x - Math.sin(a) * 0.34 * Math.cos(k * 1.3), y + 0.17 + Math.cos(a) * 0.34, z + Math.sin(a) * 0.34 * Math.sin(k * 1.3));
  }
}

export const FITTINGS: Record<string, Build> = {
  /** Hangs from the ceiling: placed at floor level like everything else. */
  fan(c) {
    c.cyl("brass", 0.06, 0.06, 0.04, 0, CEILING - 0.04, 0, 18);
    c.cyl("brass", 0.012, 0.012, 0.26, 0, CEILING - 0.3, 0, 8);
    c.cyl("brass", 0.075, 0.1, 0.09, 0, CEILING - 0.38, 0, 24);
    for (let k = 0; k < 3; k++) {
      const g = new BoxGeometry(0.52, 0.008, 0.125, 5, 1, 1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const t = p.getX(i) / 0.52 + 0.5; p.setZ(i, p.getZ(i) * (0.75 + 0.35 * t)); }
      g.rotateX(0.2); g.translate(0.36, 0, 0); g.rotateY((k / 3) * Math.PI * 2 + 0.5);
      c.geo("walnut", g, 0, CEILING - 0.335, 0);
    }
  },
  ac(c, { w = 0.92 }) {
    const y = 2.33;
    c.soft(WHITE, w, 0.29, 0.21, 0, y, 0.105, 0.035, 2);
    c.box(COAL, w - 0.12, 0.014, 0.05, 0, y + 0.012, 0.175);
    c.box(PEARL, w - 0.1, 0.012, 0.012, 0, y + 0.05, 0.21);
    c.box("glow", 0.03, 0.01, 0.003, w / 2 - 0.12, y + 0.11, 0.211);
  },
  /** Home shrine: marble step, carved back panel lit from behind, small bell and lamp. */
  pooja(c, { w = 0.8 }) {
    c.soft("walnut", w, 0.62, 0.36, 0, 0, 0, 0.012, 1);
    for (const s of [-1, 1]) c.box("brass", 0.02, 0.1, 0.02, s * 0.05, 0.3, 0.19);
    c.box("marble-slab", w + 0.04, 0.035, 0.4, 0, 0.62, 0);
    c.box("shade", w - 0.16, 1.02, 0.01, 0, 0.72, -0.165);
    // Jaali screen in front of the light.
    const n = Math.round((w - 0.1) / 0.075);
    for (let k = 0; k <= n; k++) c.box("walnut", 0.018, 1.1, 0.014, -(w - 0.1) / 2 + ((w - 0.1) / n) * k, 0.655, -0.145);
    for (let k = 0; k <= 14; k++) c.box("walnut", w - 0.08, 0.016, 0.012, 0, 0.67 + k * 0.076, -0.143);
    for (const s of [-1, 1]) c.box("walnut", 0.05, 1.14, 0.3, s * (w / 2 - 0.025), 0.655, -0.02);
    c.box("walnut", w + 0.06, 0.05, 0.36, 0, 1.79, 0);
    c.box("walnut", w - 0.16, 0.05, 0.3, 0, 1.84, 0);
    c.box("marble-slab", w * 0.5, 0.07, 0.2, 0, 0.655, -0.03);
    c.cyl("brass", 0.004, 0.004, 0.16, w * 0.3, 1.62, 0.04, 6);
    c.cyl("brass", 0.014, 0.034, 0.06, w * 0.3, 1.56, 0.04, 14);
    for (const s of [-1, 1]) { c.cyl("brass", 0.035, 0.022, 0.02, s * w * 0.32, 0.655, 0.08, 14); c.cyl("glow", 0.004, 0.009, 0.026, s * w * 0.32, 0.675, 0.08, 6); }
    for (let k = 0; k < 11; k++) { const t = k / 10 - 0.5; c.geo(k % 2 ? "#d9822b" : "#e3b23c", new SphereGeometry(0.022, 7, 5), t * (w - 0.14), 1.74 - 0.13 * (1 - 4 * t * t), 0.12); }
  },
  shoeRack(c, { w = 0.8 }) {
    c.soft("oak", w, 0.86, 0.3, 0, 0.08, 0, 0.012, 1);
    for (let k = 0; k < 3; k++) { c.box("lacquer", w - 0.06, 0.262, 0.014, 0, 0.1 + k * 0.274, 0.152); c.box("brass", 0.14, 0.01, 0.016, 0, 0.325 + k * 0.274, 0.166); }
    c.cyl("ceramic", 0.09, 0.05, 0.05, -w * 0.25, 0.94, 0, 18);
  },
  dressing(c, { w = 1 }) {
    c.soft("oak", w, 0.14, 0.4, 0, 0.64, 0, 0.01, 1);
    for (const s of [-1, 1]) c.box("brass", 0.02, 0.64, 0.34, s * (w / 2 - 0.03), 0, 0);
    c.geo("brass", new CylinderGeometry(0.36, 0.36, 0.02, 40).rotateX(Math.PI / 2), 0, 1.32, -0.185);
    c.geo("mirror", new CylinderGeometry(0.345, 0.345, 0.012, 40).rotateX(Math.PI / 2), 0, 1.32, -0.172);
    c.geo("glow", new TorusGeometry(0.372, 0.007, 6, 40), 0, 1.32, -0.192);
    bottle(c, "#c98f86", -w * 0.32, 0.78, -0.06, 0.022, 0.08); bottle(c, "#e3b23c", -w * 0.24, 0.78, -0.1, 0.018, 0.11); bottle(c, "#d7d2e2", -w * 0.36, 0.78, -0.13, 0.024, 0.13);
    c.cyl("ceramic", 0.05, 0.04, 0.07, w * 0.32, 0.78, -0.08);
    c.cloth("fabric-marigold", 0.42, 0.16, 0.34, 0, 0.3, 0.5, 0.06, 0.003, 0.09);
    for (const x of [-1, 1]) for (const z of [-1, 1]) c.cyl("brass", 0.01, 0.01, 0.31, x * 0.15, 0, 0.5 + z * 0.12, 8);
  },
  bench(c, { w = 1.3 }) {
    c.cloth("fabric-linen", w, 0.16, 0.42, 0, 0.3, 0, 0.07, 0.004, 0.1);
    for (const x of [-1, 1]) for (const z of [-1, 1]) c.cyl("walnut", 0.02, 0.014, 0.31, x * (w / 2 - 0.12), 0, z * 0.14, 10);
    c.cloth("fabric-indigo", 0.46, 0.05, 0.44, w * 0.2, 0.45, 0, 0.022, 0.006, 0.07);
  },
  floorLamp(c) {
    c.cyl("brass", 0.14, 0.15, 0.02, 0, 0, 0, 28);
    c.cyl("brass", 0.011, 0.011, 1.4, 0, 0.02, 0, 10);
    c.cyl("shade", 0.17, 0.23, 0.3, 0, 1.36, 0, 28);
  },
  clock(c) {
    c.geo("walnut", new CylinderGeometry(0.17, 0.17, 0.03, 36).rotateX(Math.PI / 2), 0, 0, 0.015);
    c.geo(WHITE, new CylinderGeometry(0.155, 0.155, 0.01, 36).rotateX(Math.PI / 2), 0, 0, 0.028);
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; c.geo(COAL, new BoxGeometry(0.008, k % 3 ? 0.014 : 0.026, 0.004).rotateZ(-a), Math.sin(a) * 0.132, Math.cos(a) * 0.132, 0.034); }
    for (const [a, l, t] of [[-0.95, 0.075, 0.011], [1.05, 0.11, 0.007]]) c.geo(INK, new BoxGeometry(t, l, 0.004).translate(0, l / 2 - 0.01, 0).rotateZ(-a), 0, 0, 0.037);
  },
  /** Family pictures, hung as a group. */
  frames(c) {
    ([[-0.52, 0.06, 0.34, 0.46, "art2"], [-0.06, 0.18, 0.42, 0.3, "art3"], [-0.06, -0.2, 0.42, 0.34, "art1"], [0.44, 0.02, 0.38, 0.5, "art3"]] as const).forEach(([x, y, w, h, id], k) => {
      c.box(k % 2 ? "walnut" : COAL, w, h, 0.022, x, y - h / 2, 0.011);
      c.box(WHITE, w - 0.03, h - 0.03, 0.004, x, y - h / 2 + 0.015, 0.022);
      c.geo(id, new PlaneGeometry(w - 0.12, h - 0.12), x, y, 0.026, false);
    });
  },
  towels(c) {
    c.box("brass", 0.62, 0.014, 0.014, 0, 1.28, 0.075);
    for (const s of [-1, 1]) c.box("brass", 0.014, 0.014, 0.08, s * 0.3, 1.28, 0.035);
    for (const [x, tone, l] of [[-0.14, "sheet", 0.62], [0.16, "fabric-indigo", 0.5]] as const) c.cloth(tone, 0.27, l, 0.045, x, 1.31 - l, 0.075, 0.018, 0.004, 0.05);
  },
  geyser(c) {
    c.cyl(WHITE, 0.17, 0.17, 0.44, 0, 2.2, 0, 24);
    c.cyl(PEARL, 0.12, 0.16, 0.03, 0, 2.17, 0, 24); c.cyl(PEARL, 0.16, 0.12, 0.03, 0, 2.64, 0, 24);
    c.geo("glow", new SphereGeometry(0.008, 6, 5), 0, 2.26, 0.17);
    for (const s of [-1, 1]) c.cyl("steel", 0.008, 0.008, 0.3, s * 0.06, 1.9, 0, 6);
  },
  bathMat(c) { c.cloth("fabric-linen", 0.78, 0.03, 0.48, 0, 0.002, 0, 0.012, 0.004, 0.06); },
  washer(c) {
    c.soft(WHITE, 0.6, 0.85, 0.58, 0, 0.02, 0, 0.02, 1);
    c.geo("steel", new TorusGeometry(0.175, 0.024, 10, 32), 0, 0.42, 0.292);
    c.geo("showerglass", new CylinderGeometry(0.165, 0.165, 0.02, 32).rotateX(Math.PI / 2), 0, 0.42, 0.298);
    c.geo(COAL, new CylinderGeometry(0.17, 0.17, 0.01, 32).rotateX(Math.PI / 2), 0, 0.42, 0.29);
    c.box(COAL, 0.56, 0.09, 0.006, 0, 0.75, 0.291);
    c.geo("steel", new CylinderGeometry(0.03, 0.03, 0.02, 18).rotateX(Math.PI / 2), 0, 0.795, 0.3);
    c.box("glow", 0.07, 0.02, 0.003, 0.15, 0.785, 0.296);
    bottle(c, "#2f5f86", -0.18, 0.87, 0, 0.045, 0.2); c.box("#dcd9d2", 0.24, 0.12, 0.3, 0.12, 0.87, 0);
  },
  books(c) { bookStack(c, 0, 0, 0, 3); },
  /** Tray with candles and a small stem vase. */
  tray(c) {
    c.soft("walnut", 0.4, 0.022, 0.26, 0, 0, 0, 0.01, 1);
    for (const [x, h] of [[-0.12, 0.09], [-0.04, 0.06]]) { c.cyl("ceramic", 0.028, 0.028, h, x, 0.022, 0.03, 14); c.cyl("glow", 0.003, 0.008, 0.022, x, 0.022 + h, 0.03, 6); }
    vaseStem(c, 0.11, 0.022, -0.02);
  },
  remote(c) { c.soft(INK, 0.045, 0.016, 0.17, 0, 0, 0, 0.006, 1); c.soft(COAL, 0.05, 0.012, 0.14, 0.09, 0, 0.02, 0.006, 1); },
  /** Warm bulbs strung between the balcony ends. */
  stringLights(c, { w = 4 }) {
    const n = Math.round(w / 0.32), y = (k: number) => 2.56 - 0.24 * Math.abs(Math.sin((k / n) * Math.PI * 2));
    for (let k = 0; k <= n; k++) {
      const x = -w / 2 + (w / n) * k;
      c.geo("glow", new SphereGeometry(0.022, 7, 6), x, y(k) - 0.045, 0);
      c.cyl(INK, 0.01, 0.01, 0.03, x, y(k) - 0.028, 0, 6);
      if (k < n) { const dy = y(k + 1) - y(k), dx = w / n; c.geo(INK, new BoxGeometry(Math.hypot(dx, dy), 0.005, 0.005).rotateZ(Math.atan2(dy, dx)), x + dx / 2, (y(k) + y(k + 1)) / 2, 0); }
    }
  },
};

/** Place settings along both sides of a dining table. */
export function tableSettings(c: Collector, w: number, top: number) {
  const n = Math.max(2, Math.round(w / 0.77));
  for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
    const x = -w / 2 + (w / n) * (k + 0.5), z = s * 0.31;
    c.box("#c7a37a", 0.4, 0.004, 0.28, x, top, z);
    c.cyl("ceramic", 0.128, 0.085, 0.014, x, top + 0.004, z, 26);
    c.cyl("ceramic", 0.09, 0.055, 0.016, x, top + 0.016, z, 22);
    c.box("#23564b", 0.05, 0.008, 0.15, x, top + 0.032, z);
    for (const q of [-1, 1]) c.box("steel", 0.012, 0.004, 0.18, x + q * 0.16, top + 0.004, z);
    c.cyl("showerglass", 0.034, 0.028, 0.11, x + 0.17, top, z - s * 0.17, 14);
  }
}

/** Kitchen worktop as someone would leave it. Origin is the middle of the run. */
export function worktop(c: Collector, w: number) {
  const hob = w * 0.2;
  // Four burners with pan supports, and a pan on the go.
  for (const a of [-0.17, 0.17]) for (const b of [-0.1, 0.13]) {
    c.cyl("brass", 0.03, 0.036, 0.012, hob + a, 0.912, b, 14);
    for (let q = 0; q < 2; q++) c.box(COAL, q ? 0.012 : 0.17, 0.014, q ? 0.17 : 0.012, hob + a, 0.926, b);
  }
  c.cyl("steel", 0.105, 0.095, 0.11, hob - 0.17, 0.94, -0.1, 24); c.cyl("steel", 0.108, 0.108, 0.008, hob - 0.17, 1.05, -0.1, 24); c.cyl(INK, 0.014, 0.014, 0.024, hob - 0.17, 1.058, -0.1, 10);
  c.cyl(COAL, 0.12, 0.1, 0.045, hob + 0.17, 0.94, 0.13, 24); c.box(COAL, 0.022, 0.016, 0.19, hob + 0.17, 0.965, 0.32);
  // Chimney hood.
  c.box("steel", 0.6, 0.05, 0.46, hob, 1.56, -0.06);
  c.box("glow", 0.3, 0.004, 0.03, hob, 1.556, 0.05);
  const g = new CylinderGeometry(0.16, 0.42, 0.2, 4, 1); g.rotateY(Math.PI / 4); g.scale(0.98, 1, 0.75);
  c.geo("steel", g, hob, 1.71, -0.07);
  c.box("steel", 0.24, CEILING - 1.8, 0.22, hob, 1.8, -0.16);
  // Built-in oven under the hob.
  c.box(INK, 0.58, 0.56, 0.012, hob, 0.2, 0.284); c.box("steel", 0.46, 0.018, 0.03, hob, 0.66, 0.3); c.box("glow", 0.08, 0.02, 0.004, hob, 0.71, 0.291);
  // Jars, kettle and toaster.
  const left = -w / 2;
  for (let k = 0; k < 3; k++) { c.cyl(["#efe3cd", "#b5532f", "#e3b23c"][k], 0.042, 0.042, 0.13 - k * 0.02, left + 0.09 + k * 0.1, 0.9, -0.2, 16); c.cyl("oak", 0.044, 0.044, 0.018, left + 0.09 + k * 0.1, 1.03 - k * 0.02, -0.2, 16); }
  if (w > 2.4) {
    c.soft(COAL, 0.28, 0.19, 0.17, w / 2 - 0.2, 0.9, -0.12, 0.03, 2); for (const s of [-1, 1]) c.box(IRON, 0.2, 0.004, 0.025, w / 2 - 0.2, 1.09, -0.12 + s * 0.035);
  }
  if (w > 4) {
    c.soft(COAL, 0.5, 0.28, 0.36, -0.35, 0.9, -0.08, 0.012, 1); c.box(INK, 0.35, 0.2, 0.004, -0.41, 0.94, 0.101); c.box("glow", 0.06, 0.02, 0.004, -0.16, 1.1, 0.102);
  }
  const kx = w > 2.4 ? w / 2 - 0.52 : w / 2 - 0.12;
  c.cyl("steel", 0.055, 0.075, 0.17, kx, 0.915, -0.17, 20); c.cyl(INK, 0.075, 0.075, 0.015, kx, 0.9, -0.17, 20); c.geo(INK, new TorusGeometry(0.055, 0.009, 6, 14, Math.PI).rotateZ(-Math.PI / 2), kx + 0.06, 1.0, -0.17);
  bottle(c, "#9fc3c9", -w * 0.25 + 0.32, 0.9, -0.21, 0.026, 0.13);
}

const dry = (r?: Room) => !!r && r.kind !== "core";
const at = (plan: Plan, x: number, z: number) => plan.rooms.find((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);

/** Rooms that get a dropped ceiling with a light cove. */
export const coved = (r: Room) => ["living", "bed", "study"].includes(r.kind) && Math.min(r.x1 - r.x0, r.z1 - r.z0) > 2.7;
export const COVE = { drop: 0.12, width: 0.5 };

function ceilings(c: Collector, plan: Plan) {
  for (const r of plan.rooms) {
    if (!coved(r)) continue;
    const { drop, width: b } = COVE, y = CEILING - drop, w = r.x1 - r.x0, d = r.z1 - r.z0;
    c.place(0, 0, 0);
    const run = (x0: number, z0: number, x1: number, z1: number) => {
      // Short pieces keep the painted light smooth.
      const n = Math.ceil(Math.max(x1 - x0, z1 - z0) / 1.6);
      for (let k = 0; k < n; k++) { const f = (a: number, q: number, t: number) => a + ((q - a) * t) / n; const lx = x1 - x0 > z1 - z0; const [a0, a1, c0, c1] = lx ? [f(x0, x1, k), f(x0, x1, k + 1), z0, z1] : [x0, x1, f(z0, z1, k), f(z0, z1, k + 1)]; c.box("ceilingboard", a1 - a0, 0.045, c1 - c0, (a0 + a1) / 2, y, (c0 + c1) / 2); }
    };
    run(r.x0, r.z0, r.x1, r.z0 + b); run(r.x0, r.z1 - b, r.x1, r.z1); run(r.x0, r.z0 + b, r.x0 + b, r.z1 - b); run(r.x1 - b, r.z0 + b, r.x1, r.z1 - b);
    const s = b - 0.06, top = y + 0.045;
    c.box("cove", w - 2 * s, 0.012, 0.012, r.x0 + w / 2, top, r.z0 + s); c.box("cove", w - 2 * s, 0.012, 0.012, r.x0 + w / 2, top, r.z1 - s);
    c.box("cove", 0.012, 0.012, d - 2 * s, r.x0 + s, top, r.z0 + d / 2); c.box("cove", 0.012, 0.012, d - 2 * s, r.x1 - s, top, r.z0 + d / 2);
  }
}
/** Small lamps standing in for the cove strips when light is baked. */
export function coveLamps(plan: Plan) {
  const out: [number, number, number][] = [], y = CEILING - 0.045, s = COVE.width - 0.03;
  for (const r of plan.rooms) {
    if (!coved(r)) continue;
    const line = (x0: number, z0: number, x1: number, z1: number) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.34); for (let k = 0; k < n; k++) out.push([x0 + ((x1 - x0) * (k + 0.5)) / n, y, z0 + ((z1 - z0) * (k + 0.5)) / n]); };
    line(r.x0 + s, r.z0 + s, r.x1 - s, r.z0 + s); line(r.x0 + s, r.z1 - s, r.x1 - s, r.z1 - s); line(r.x0 + s, r.z0 + s, r.x0 + s, r.z1 - s); line(r.x1 - s, r.z0 + s, r.x1 - s, r.z1 - s);
  }
  return out;
}

/** Architraves round every doorway, with a switchboard beside the latch. */
function doorways(c: Collector, plan: Plan) {
  for (const w of getWalls(plan)) for (const o of w.openings) {
    if (o.kind !== "door" && o.kind !== "open") continue;
    const h = headOf(o), mat = o.kind === "door" ? "walnut" : "trim", len = o.to - o.from, mid = (o.from + o.to) / 2;
    for (const side of [-1, 1]) {
      const off = w.at + side * (w.t / 2 + 0.009), probe = w.at + side * (w.t / 2 + 0.1);
      const room = w.axis === "x" ? at(plan, mid, probe) : at(plan, probe, mid);
      if (!dry(room)) continue;
      const put = (along: number) => (w.axis === "x" ? c.place(along, 0, off, side > 0 ? 0 : 180) : c.place(off, 0, along, side > 0 ? 90 : -90));
      put(o.from - 0.03); c.box(mat, 0.07, h + 0.06, 0.018, 0, 0, 0);
      put(o.to + 0.03); c.box(mat, 0.07, h + 0.06, 0.018, 0, 0, 0);
      put(mid); c.box(mat, len + 0.13, 0.07, 0.018, 0, h - 0.005, 0);
      if (o.kind !== "door") continue;
      // Switches on whichever side of the frame still has wall in this room.
      const spots = o.hinge === "to" ? [o.from - 0.2, o.to + 0.2] : [o.to + 0.2, o.from - 0.2];
      const spot = spots.find((p) => p > w.from + 0.1 && p < w.to - 0.1 && !w.openings.some((q) => q !== o && p > q.from - 0.12 && p < q.to + 0.12) && (w.axis === "x" ? at(plan, p, probe) : at(plan, probe, p)) === room);
      if (spot === undefined) continue;
      put(spot);
      c.soft(WHITE, 0.17, 0.09, 0.012, 0, 1.12, 0, 0.005, 1);
      for (let k = 0; k < 4; k++) c.box(k === 3 ? GREY : PEARL, 0.028, 0.05, 0.006, -0.054 + k * 0.036, 1.14, 0.007);
    }
    // Lining inside the opening.
    if (o.kind === "door") for (const [p, s] of [[o.from, 1], [o.to, -1]] as const) { if (w.axis === "x") c.place(p + s * 0.006, 0, w.at); else c.place(w.at, 0, p + s * 0.006, 90); c.box("walnut", 0.012, h, w.t + 0.02, 0, 0, 0); }
  }
}

export function fitOut(c: Collector, plan: Plan) {
  ceilings(c, plan);
  doorways(c, plan);
}
