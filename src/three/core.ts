import { BoxGeometry, BufferAttribute, Color, CylinderGeometry, IcosahedronGeometry, type BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { coreOf, LIFT_DOOR, STEPS } from "@/data/core";
import { CEILING, type PlanId } from "@/data/plans";

type Rect = [number, number, number, number];
const TOP = CEILING + 0.04;

/**
 * The lift lobby with its two cars, stair and service shafts, seen with the ceiling lifted off.
 * Its lamps are worked out per vertex here, so the mesh draws unlit in a single call.
 */
export function coreGeometry(id: PlanId) {
  const c = coreOf(id);
  const parts: { g: BufferGeometry; color: string; glow: number }[] = [];
  const blocks: number[][] = [];
  const add = (g: BufferGeometry, color: string, glow = 0) => { parts.push({ g: g.index ? g.toNonIndexed() : g, color, glow }); };
  const box = (color: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, glow = 0) => {
    const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
    const cut = (n: number) => Math.max(1, Math.min(14, Math.round(n / 0.4)));
    add(new BoxGeometry(w, h, d, cut(w), cut(h), cut(d)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color, glow);
  };
  const wall = (color: string, [x0, z0, x1, z1]: Rect, y0 = 0) => {
    box(color, x0, y0, z0, x1, TOP, z1);
    box("#4a4b5c", x0, TOP, z0, x1, TOP + 0.012, z1, 0.5);
    blocks.push([x0, y0, z0, x1, TOP, z1]);
  };
  const lobbyFront = id === "penthouse" ? c.z1 : c.walls[0][1];
  const face = c.lifts[0].z1;

  // Stone floor with a darker border and a runner in front of the lifts.
  box("#d8cfc0", -2.9, -0.004, c.z0, 2.9, 0.004, c.z1);
  for (const [a, b] of [[face + 0.12, face + 0.2], [lobbyFront - 0.2, lobbyFront - 0.12]]) box("#4b4038", -2.75, 0.004, a, 2.75, 0.007, b);

  for (const w of c.walls) wall("#d9cdbb", w);
  for (const [x0, z0, x1, z1] of c.shafts) wall("#c3b8a8", [x0, z0, x1, z1]);

  c.lifts.forEach((l, n) => {
    const t = 0.12, d = l.door, h = LIFT_DOOR / 2;
    // Shaft walls, open at the top so the car can be seen.
    wall("#cfc4b4", [l.x0, l.z0, l.x0 + t, l.z1]);
    wall("#cfc4b4", [l.x1 - t, l.z0, l.x1, l.z1]);
    wall("#cfc4b4", [l.x0 + t, l.z0, l.x1 - t, l.z0 + t]);
    wall("#7b5a3f", [l.x0 + t, l.z1 - t, d - h, l.z1]);
    wall("#7b5a3f", [d + h, l.z1 - t, l.x1 - t, l.z1]);
    wall("#7b5a3f", [d - h, l.z1 - t, d + h, l.z1], 2.2);
    // The car: dark floor, panelled sides, mirror, handrail and a control panel.
    const [a0, b0, a1, b1] = [l.x0 + t + 0.06, l.z0 + t + 0.06, l.x1 - t - 0.06, l.z1 - t - 0.1];
    box("#5b4a3e", a0, 0.005, b0, a1, 0.03, b1);
    box("#b98f62", a0, 0.03, b0, a0 + 0.03, 2.4, b1);
    box("#b98f62", a1 - 0.03, 0.03, b0, a1, 2.4, b1);
    box("#b98f62", a0, 0.03, b0, a1, 2.4, b0 + 0.03);
    box("#c9d6de", a0 + 0.25, 1.0, b0 + 0.03, a1 - 0.25, 2.2, b0 + 0.04, 0.35);
    box("#e9dcc4", a0 + 0.1, 0.9, b0 + 0.05, a1 - 0.1, 0.94, b0 + 0.09);
    box("#e9dcc4", a1 - 0.06, 0.9, b1 - 0.4, a1 - 0.03, 1.5, b1 - 0.18);
    // One car waits with its doors open; the other is shut.
    const open = n === 0 ? h - 0.07 : 0;
    for (const s of [-1, 1]) {
      const [p, q] = s < 0 ? [d - h - open, d - open] : [d + open, d + h + open];
      box("#c6bba8", p + 0.006, 0.01, l.z1 - 0.08, q - 0.006, 2.18, l.z1 - 0.05);
    }
    // Brass surround, floor display and call button.
    for (const s of [-1, 1]) box("#c79a55", d + s * h - 0.035, 0, l.z1, d + s * h + 0.035, 2.24, l.z1 + 0.03);
    box("#c79a55", d - h - 0.035, 2.2, l.z1, d + h + 0.035, 2.27, l.z1 + 0.03);
    box("#1b1c28", d - 0.2, 2.36, l.z1, d + 0.2, 2.52, l.z1 + 0.025);
    box("#ffb45c", d - 0.1, 2.4, l.z1 + 0.025, d + 0.1, 2.48, l.z1 + 0.03, 1);
    box("#e9dcc4", d + h + 0.12, 1.0, l.z1, d + h + 0.22, 1.25, l.z1 + 0.02);
    box("#ffb45c", d + h + 0.15, 1.1, l.z1 + 0.02, d + h + 0.19, 1.14, l.z1 + 0.025, 1);
    box("#6d3246", d - 0.55, 0.004, l.z1 + 0.25, d + 0.55, 0.016, l.z1 + 0.85);
  });

  // Dog-leg stair: up to a half landing, then back towards the lobby.
  const { x0, x1, from, to, run } = c.stair, dir = Math.sign(to - from), mid = (x0 + x1) / 2, rise = 1.65 / STEPS;
  const span = (color: string, p0: number, y0: number, a: number, p1: number, y1: number, b: number) => box(color, p0, y0, Math.min(a, b), p1, y1, Math.max(a, b));
  const land = from + dir * run * STEPS;
  for (let i = 0; i < STEPS; i++) {
    const a = from + dir * run * i, b = a + dir * run, up = rise * (i + 1), back = Math.min(TOP, 3.3 - rise * (i + 1));
    span("#c9bca8", x0, 0, a, mid - 0.06, up - 0.03, b);
    span("#8d7b68", x0, up - 0.03, a - dir * 0.02, mid - 0.06, up, b);
    span("#c9bca8", mid + 0.06, 0, a, x1, back - 0.03, b);
    span("#8d7b68", mid + 0.06, back - 0.03, a - dir * 0.02, x1, back, b);
    if (i % 2 === 0) span("#2c2d3a", mid - 0.1, up, a + dir * 0.1, mid - 0.07, up + 0.9, a + dir * 0.13);
  }
  span("#8d7b68", x0, 0, land, x1, 1.65, to);
  // Sloping handrail beside the lower flight.
  const len = Math.hypot(run * STEPS, 1.65);
  add(new BoxGeometry(0.05, 0.05, len, 1, 1, 8).rotateX(-dir * Math.atan2(1.65, run * STEPS)).translate(mid - 0.085, 0.92 + 1.65 / 2 + rise / 2, (from + land) / 2), "#b98f62");

  // A plant either side and, on shared floors, a bench and the fire hose cabinet.
  const plant = (x: number, z: number) => {
    add(new CylinderGeometry(0.2, 0.15, 0.42, 16, 2).translate(x, 0.21, z), "#e4ddd2");
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.05 + (i % 3) * 0.09; add(new IcosahedronGeometry(0.17 + (i % 2) * 0.05, 1).scale(1, 1.25, 1).translate(x + Math.cos(a) * r, 0.62 + (i % 4) * 0.16, z + Math.sin(a) * r), i % 2 ? "#3f7a4d" : "#2f6340"); }
  };
  if (id === "penthouse") plant(2.5, c.z1 - 0.4);
  else {
    plant(0, -7.2);
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [-2.5, -1.1] : [1.1, 2.5];
      box("#7b5a3f", a, 0.36, lobbyFront - 0.45, b, 0.42, lobbyFront - 0.05);
      for (const x of [a + 0.08, b - 0.14]) box("#2c2d3a", x, 0, lobbyFront - 0.42, x + 0.06, 0.36, lobbyFront - 0.08);
    }
    box("#b3283a", 0.82, 0.9, -6.6, 0.85, 1.7, -5.9);
  }

  /* Warm downlights over the lobby, one in each car and one above the stair. */
  const lamps: [number, number, number, number][] = [
    ...[-2, 0, 2].map((x) => [x, 2.8, (face + lobbyFront) / 2, 1.25] as [number, number, number, number]),
    ...c.lifts.map((l) => [(l.x0 + l.x1) / 2, 2.5, (l.z0 + l.z1) / 2, 0.8] as [number, number, number, number]),
    [mid, 3.6, (from + to) / 2, 1.5],
  ];
  if (id !== "penthouse") lamps.push([0, 2.8, -5.6, 0.7]);
  const blocked = (o: number[], l: number[]) => blocks.some((b) => {
    let near = 0, far = 1;
    for (let k = 0; k < 3; k++) {
      const d = l[k] - o[k];
      if (Math.abs(d) < 1e-6) { if (o[k] <= b[k] || o[k] >= b[k + 3]) return false; continue; }
      const p = (b[k] - o[k]) / d, q = (b[k + 3] - o[k]) / d;
      near = Math.max(near, Math.min(p, q)); far = Math.min(far, Math.max(p, q));
    }
    return far - near > 1e-3;
  });
  const ink = new Color();
  for (const { g, color, glow } of parts) {
    g.deleteAttribute("uv");
    const p = g.attributes.position, n = g.attributes.normal, out = new Float32Array(p.count * 3);
    ink.set(color);
    const seen = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      let light = glow ? glow * 2.2 : 0;
      if (!glow) {
        const at = [p.getX(i), p.getY(i), p.getZ(i)], up = [n.getX(i), n.getY(i), n.getZ(i)];
        const key = [...at, ...up].map((v) => v.toFixed(2)).join();
        const known = seen.get(key);
        if (known !== undefined) light = known;
        else {
          const o = at.map((v, k) => v + up[k] * 0.03);
          light = 0.2 + 0.08 * Math.max(0, up[1]);
          for (const l of lamps) {
            const d = [l[0] - o[0], l[1] - o[1], l[2] - o[2]], r2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
            const facing = (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / Math.sqrt(r2);
            if (facing > 0 && !blocked(o, l)) light += (l[3] * facing * 2.4) / (r2 + 1.2);
          }
          seen.set(key, light);
        }
      }
      out[i * 3] = ink.r * light; out[i * 3 + 1] = ink.g * light * (glow ? 1 : 0.94); out[i * 3 + 2] = ink.b * light * (glow ? 1 : 0.84);
    }
    g.setAttribute("color", new BufferAttribute(out, 3));
    g.deleteAttribute("normal");
  }
  return mergeGeometries(parts.map((q) => q.g))!;
}
