/**
 * Bakes each flat into public/flats/<plan>.bin (geometry with per-vertex light on
 * furniture) and <plan>-day|eve.webp lightmaps. A small ray tracer gathers sky, sun
 * bounce and lamp light over several bounces, so the browser only adds direct sun.
 *
 *   node scripts/bake.mjs [plan] [rays]
 */
import { Worker, isMainThread, workerData, parentPort } from "node:worker_threads";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { MeshoptEncoder } from "meshoptimizer";
import { traverse, buildBvh } from "./bvh.mjs";
import { PLANS, CEILING } from "../src/data/plans.ts";
import { buildShell } from "../src/geometry/shell.ts";
import { buildFurniture, downlights } from "../src/geometry/furniture.ts";
import { coveLamps } from "../src/geometry/fittings.ts";
import { getWalls } from "../src/geometry/walls.ts";

const SUN = norm([0.5, 0.62, 0.78]);
const SUN_E = 5.2;
const DAY_LAMPS = 1;
const WARM = [1, 0.83, 0.64];
const ALBEDO = {
  wall: [0.8, 0.78, 0.74], ceiling: [0.86, 0.85, 0.83], marble: [0.72, 0.71, 0.69], bathfloor: [0.5, 0.5, 0.49], bathtile: [0.72, 0.73, 0.72],
  "fabric-linen": [0.68, 0.61, 0.51], "fabric-indigo": [0.12, 0.15, 0.27], "fabric-marigold": [0.5, 0.18, 0.06], print: [0.25, 0.27, 0.36], sheet: [0.8, 0.79, 0.76],
  walnut: [0.13, 0.08, 0.05], oak: [0.48, 0.34, 0.21], lacquer: [0.67, 0.62, 0.54], "lacquer-deep": [0.26, 0.25, 0.17], stone: [0.3, 0.3, 0.29], "marble-slab": [0.72, 0.71, 0.69],
  parquet: [0.5, 0.38, 0.26], trim: [0.8, 0.79, 0.76],
  rug: [0.68, 0.61, 0.51], curtain: [0.72, 0.69, 0.63], leaf: [0.1, 0.22, 0.07], ceramic: [0.8, 0.8, 0.78], black: [0.03, 0.03, 0.03], paint: [0.55, 0.52, 0.48], ceilingboard: [0.86, 0.85, 0.83], steel: [0.5, 0.5, 0.5], brass: [0.6, 0.42, 0.2],
};
const EMIT = { glow: 9, shade: 4.2, screen: 1.1 };
const CLEAR = new Set(["showerglass"]);

function norm(a) { const l = Math.hypot(...a); return a.map((x) => x / l); }

/* ---------- ray tracing core, shared by main thread and workers ---------- */
/* ---------- worker: gather light for a slice of samples ---------- */
if (!isMainThread) {
  const S = workerData;
  const { sp, sn, day, eve, sunE, triV, triB, triKind, alb, emi, lamps } = S;
  let seed = 1 + S.id * 7919;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const [sx, sy, sz] = S.sun;

  parentPort.on("message", ({ pass, from, to, rays, outDay, outEve }) => {
    for (let i = from; i < to; i++) {
      const nx = sn[i * 3], ny = sn[i * 3 + 1], nz = sn[i * 3 + 2];
      const ox = sp[i * 3] + nx * 0.006, oy = sp[i * 3 + 1] + ny * 0.006, oz = sp[i * 3 + 2] + nz * 0.006;
      if (pass === "direct") {
        const c = nx * sx + ny * sy + nz * sz;
        if (c > 0 && traverse(S, ox, oy, oz, sx, sy, sz, 1e4, true) < 0) sunE[i] = c * S.sunStrength;
        let e = 0;
        for (let l = 0; l < lamps.length; l += 6) {
          const kind = lamps[l + 4];
          let hitE = 0;
          for (let k = 0; k < 4; k++) {
            const r = kind ? 0.12 : 0.07;
            const lx = lamps[l] + (rnd() - 0.5) * r * 2 - ox, ly = lamps[l + 1] - oy, lz = lamps[l + 2] + (rnd() - 0.5) * r * 2 - oz;
            const d2 = lx * lx + ly * ly + lz * lz;
            if (d2 > lamps[l + 5]) break;
            const d = Math.sqrt(d2), dx = lx / d, dy = ly / d, dz = lz / d;
            const cs = dx * nx + dy * ny + dz * nz;
            if (cs <= 0) continue;
            const beam = kind ? 1 : Math.max(0, dy) ** 2.2;
            if (beam < 0.01) continue;
            if (traverse(S, ox, oy, oz, dx, dy, dz, d - 0.03, true) < 0) hitE += (cs * beam * lamps[l + 3]) / Math.max(d2, 0.05);
          }
          e += hitE / 4;
        }
        outEve[i * 3] = e * S.warm[0]; outEve[i * 3 + 1] = e * S.warm[1]; outEve[i * 3 + 2] = e * S.warm[2];
        continue;
      }
      // Tangent frame.
      const s = nz >= 0 ? 1 : -1, a = -1 / (s + nz), b = nx * ny * a;
      const t1x = 1 + s * nx * nx * a, t1y = s * b, t1z = -s * nx, t2x = b, t2y = s + ny * ny * a, t2z = -ny;
      let dr = 0, dg = 0, db = 0, er = 0, eg = 0, eb = 0;
      const r0 = rnd(), r1 = rnd();
      for (let k = 0; k < rays; k++) {
        const u1 = (k + 0.5) / rays, u2 = (k * 0.61803398875 + r1) % 1;
        const uu = (u1 + r0 / rays) % 1, r = Math.sqrt(uu), ph = 6.2831853 * u2;
        const x = r * Math.cos(ph), y = r * Math.sin(ph), z = Math.sqrt(1 - uu);
        const dx = x * t1x + y * t2x + z * nx, dy = x * t1y + y * t2y + z * ny, dz = x * t1z + y * t2z + z * nz;
        const h = traverse(S, ox, oy, oz, dx, dy, dz, 1e4, false);
        if (h < 0) {
          if (dy > 0) { const g = 1 - dy; dr += 2.5 + 1.1 * g; dg += 2.8 + 0.9 * g; db += 3.3 + 0.4 * g; er += 0.02 + 0.13 * g; eg += 0.028 + 0.09 * g; eb += 0.06 + 0.07 * g; }
          else { dr += 1.5; dg += 1.42; db += 1.28; er += 0.13; eg += 0.095; eb += 0.065; }
          continue;
        }
        const m = triKind[h];
        const back = S.tn[h * 3] * dx + S.tn[h * 3 + 1] * dy + S.tn[h * 3 + 2] * dz > 0;
        const em = emi[m]; er += em * S.warm[0]; eg += em * S.warm[1]; eb += em * S.warm[2];
        const base = triB[h];
        if (base < 0) { const q = 1; dr += q; dg += q; db += q * 0.95; er += 0.01; eg += 0.01; eb += 0.01; continue; }
        if (back && base > 0) continue;
        // Interpolate irradiance already stored at the triangle's three samples.
        const w1 = S.u, w2 = S.v, w0 = 1 - w1 - w2;
        const A = triV[h * 3], B = triV[h * 3 + 1], C = triV[h * 3 + 2];
        let i0 = A, i1 = B, i2 = C, f0 = w0, f1 = w1, f2 = w2;
        if (base > 0) { // Lightmapped: nearest texel at the hit point.
          const o = (base - 1) * 14, ch = S.charts;
          const hx = ox + dx * S.t - ch[o], hy = oy + dy * S.t - ch[o + 1], hz = oz + dz * S.t - ch[o + 2];
          const cu = Math.max(0, Math.min(1, (hx * ch[o + 3] + hy * ch[o + 4] + hz * ch[o + 5]) / ch[o + 9])), cv = Math.max(0, Math.min(1, (hx * ch[o + 6] + hy * ch[o + 7] + hz * ch[o + 8]) / ch[o + 10]));
          i0 = i1 = i2 = ch[o + 13] + Math.round(cv * (ch[o + 12] - 1)) * ch[o + 11] + Math.round(cu * (ch[o + 11] - 1)); f0 = 1; f1 = f2 = 0;
        }
        const sun = sunE[i0] * f0 + sunE[i1] * f1 + sunE[i2] * f2, p = 0.3183;
        const ar = alb[m * 3] * p, ag = alb[m * 3 + 1] * p, ab = alb[m * 3 + 2] * p;
        const g = (q, c) => q[i0 * 3 + c] * f0 + q[i1 * 3 + c] * f1 + q[i2 * 3 + c] * f2;
        dr += ar * (g(day, 0) + sun); dg += ag * (g(day, 1) + sun * 0.94); db += ab * (g(day, 2) + sun * 0.84);
        er += ar * g(eve, 0); eg += ag * g(eve, 1); eb += ab * g(eve, 2);
      }
      const q = Math.PI / rays, o = i * 3;
      outDay[o] = dr * q; outDay[o + 1] = dg * q; outDay[o + 2] = db * q; outEve[o] = er * q; outEve[o + 1] = eg * q; outEve[o + 2] = eb * q;
    }
    parentPort.postMessage(0);
  });
} else {
  await main();
}

/* ---------- main ---------- */
async function main() {
  const only = process.argv[2] && process.argv[2] !== "all" ? [process.argv[2]] : Object.keys(PLANS);
  const rays = +(process.argv[3] ?? 160);
  const threads = +(process.env.THREADS ?? 3);
  await mkdir("public/flats", { recursive: true });
  await MeshoptEncoder.ready;
  const models = { ...JSON.parse(await readFile(".work/models.json", "utf8")), ...JSON.parse(await readFile(".work/props.json", "utf8")) };
  const looks = {};
  for (const parts of Object.values(models)) for (const p of parts) {
    ALBEDO[p.name] = p.avg;
    looks[p.name] = { map: p.map, arm: p.arm, nor: p.nor, alpha: p.alpha, color: p.color.slice(0, 3), rough: p.rough, metal: p.metal };
  }
  await writeFile("src/three/model-looks.json", JSON.stringify(looks));
  for (const id of only) await bake(PLANS[id], models, rays, threads);
}

async function bake(plan, models, rays, threads) {
  const t0 = Date.now();
  const shell = buildShell(plan, plan.id === "penthouse" ? 8 : 10);
  const furn = buildFurniture(plan, models);
  const { charts, size } = shell;
  const shared = (T, n) => new T(new SharedArrayBuffer(n * T.BYTES_PER_ELEMENT));

  // Samples: every lightmap texel, then every furniture vertex.
  const texels = charts.reduce((s, c) => s + c.tw * c.th, 0);
  const verts = [...furn.values()].reduce((s, m) => s + m.position.length / 3, 0);
  const N = texels + verts;
  const sp = shared(Float32Array, N * 3), sn = shared(Float32Array, N * 3);
  const chartData = shared(Float64Array, charts.length * 14);
  let q = 0;
  charts.forEach((c, i) => {
    chartData.set([...c.o, ...c.u, ...c.v, c.w, c.h, c.tw, c.th, q], i * 14);
    for (let y = 0; y < c.th; y++) for (let x = 0; x < c.tw; x++, q++) {
      const a = Math.min(c.w - 0.004, Math.max(0.004, (x / (c.tw - 1)) * c.w)), b = Math.min(c.h - 0.004, Math.max(0.004, (y / (c.th - 1)) * c.h));
      for (let k = 0; k < 3; k++) { sp[q * 3 + k] = c.o[k] + c.u[k] * a + c.v[k] * b; sn[q * 3 + k] = c.n[k]; }
    }
  });
  const pos = [], idx = [], kinds = [], bases = [], sampleOf = [];
  const mats = [], matIx = (m) => { let i = mats.indexOf(m); if (i < 0) i = mats.push(m) - 1; return i; };
  const addTris = (m, mat, sampleBase, chart) => {
    const vb = pos.length / 3, k = matIx(mat);
    for (const p of m.position) pos.push(p);
    for (let i = 0; i < m.index.length; i += 3) {
      idx.push(vb + m.index[i], vb + m.index[i + 1], vb + m.index[i + 2]); kinds.push(k);
      bases.push(chart ? chart[i / 3] + 1 : sampleBase < 0 ? -1 : 0);
      for (let j = 0; j < 3; j++) sampleOf.push(sampleBase < 0 ? 0 : sampleBase + (chart ? 0 : m.index[i + j]));
    }
  };
  for (const [mat, m] of shell.meshes) addTris(m, mat, 0, m.chart);
  for (const [mat, m] of furn) {
    const n = m.position.length / 3;
    sp.set(m.position, q * 3); sn.set(m.normal, q * 3);
    if (!CLEAR.has(mat)) addTris(m, mat, q, null);
    q += n;
  }
  // The building around the flat: slabs, balcony above, outer wall skins.
  const slab = (x0, y0, z0, x1, y1, z1) => {
    const p = [x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1];
    addTris({ position: p, index: [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0] }, "outside", -1, null);
  };
  const zMin = plan.facade.some((f) => f.axis === "x" && f.at === 0) ? -0.5 : 0, xMin = plan.id === "penthouse" ? -0.5 : 0;
  for (const y of [-0.33, CEILING + 0.02]) {
    slab(xMin, y, zMin, plan.width + 0.5, y + 0.3, plan.depth + 0.5);
    for (const b of plan.balconies) slab(b.x0, y, b.z0, b.x1, y + 0.3, b.z1);
  }

  const T = idx.length / 3;
  const order = Uint32Array.from({ length: T }, (_, i) => i);
  const nodes0 = buildBvh(pos, idx, order);
  const nodes = shared(Float64Array, nodes0.length); nodes.set(nodes0);
  const tri = shared(Float64Array, T * 9), tn = shared(Float32Array, T * 3), triV = shared(Uint32Array, T * 3), triB = shared(Int32Array, T), triKind = shared(Uint16Array, T);
  for (let i = 0; i < T; i++) {
    const t = order[i], P = (j) => [0, 1, 2].map((k) => pos[idx[t * 3 + j] * 3 + k]);
    const [a, b, c] = [P(0), P(1), P(2)], e1 = b.map((v, k) => v - a[k]), e2 = c.map((v, k) => v - a[k]);
    tri.set([...a, ...e1, ...e2], i * 9);
    tn.set([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], i * 3);
    for (let j = 0; j < 3; j++) triV[i * 3 + j] = sampleOf[t * 3 + j];
    triB[i] = bases[t]; triKind[i] = kinds[t];
  }
  const alb = shared(Float32Array, mats.length * 3), emi = shared(Float32Array, mats.length);
  mats.forEach((m, i) => { alb.set(ALBEDO[m] ?? [0.4, 0.4, 0.4], i * 3); emi[i] = EMIT[m] ?? 0; });
  const lamps = [];
  for (const [x, y, z] of downlights(plan)) lamps.push(x, y - 0.03, z, 5.2, 0, 49);
  for (const [x, y, z] of coveLamps(plan)) lamps.push(x, y, z, 0.11, 1, 2.2);
  for (const i of plan.items) {
    if (i.k === "nightstand") { const a = ((i.r ?? 0) * Math.PI) / 180; lamps.push(i.x + 0.08 * Math.cos(a) - 0.05 * Math.sin(a), 0.98, i.z - 0.08 * Math.sin(a) - 0.05 * Math.cos(a), 0.75, 1, 20); }
    if (i.k === "floorLamp") lamps.push(i.x, 1.72, i.z, 1.1, 1, 36, i.x, 1.32, i.z, 1.1, 1, 36);
    if (i.k === "pendant") lamps.push(i.x, 2.24, i.z, 1.5, 1, 36);
  }
  const day = shared(Float32Array, N * 3), eve = shared(Float32Array, N * 3), day2 = shared(Float32Array, N * 3), eve2 = shared(Float32Array, N * 3), direct = shared(Float32Array, N * 3), sunE = shared(Float32Array, N);
  const data = { sp, sn, day, eve, sunE, nodes, tri, tn, triV, triB, triKind, alb, emi, lamps, charts: chartData, sun: SUN, sunStrength: SUN_E, warm: WARM };
  const pool = Array.from({ length: threads }, (_, id) => new Worker(new URL(import.meta.url), { workerData: { ...data, id } }));
  const run = (msg) => new Promise((done, fail) => {
    const step = Math.ceil(N / (threads * 12)); let next = 0, left = 0;
    const feed = (w) => { if (next >= N) { if (!left) done(); return; } const from = next; next = Math.min(N, next + step); left++; w.postMessage({ ...msg, from, to: next }); };
    for (const w of pool) { w.removeAllListeners(); w.on("error", fail); w.on("message", () => { left--; feed(w); }); feed(w); }
  });
  console.log(`${plan.id}: ${texels} texels, ${verts} vertices, ${T} triangles, atlas ${size}`);
  await run({ pass: "direct", outDay: day2, outEve: direct });
  eve.set(direct);
  for (const n of [Math.ceil(rays / 5), Math.ceil(rays / 3), rays]) {
    await run({ pass: "gather", rays: n, outDay: day2, outEve: eve2 });
    day.set(day2);
    for (let i = 0; i < N * 3; i++) eve[i] = eve2[i] + direct[i];
  }
  pool.forEach((w) => w.terminate());
  // Daytime keeps the ceiling lights on low, in a neutral white, so inner rooms are never dark.
  for (let i = 0; i < N * 3; i++) day[i] += (eve[i] / WARM[i % 3]) * DAY_LAMPS * [1, 0.95, 0.87][i % 3];

  // Texels buried in a neighbouring wall are black: refill them from lit neighbours, then smooth.
  const walls = getWalls(plan).flatMap((w) => { const out = []; let p = w.from; const put = (a, b) => b > a && out.push(w.axis === "x" ? [a, w.at - w.t / 2, b, w.at + w.t / 2] : [w.at - w.t / 2, a, w.at + w.t / 2, b]); for (const o of w.openings) { put(p, o.from); p = o.to; } put(p, w.to); return out; });
  const buried = (i) => { const x = sp[i * 3] + sn[i * 3] * 0.01, z = sp[i * 3 + 2] + sn[i * 3 + 2] * 0.01; return walls.some((w) => x > w[0] && x < w[2] && z > w[1] && z < w[3]); };
  q = 0;
  const atlas = [new Float32Array(size * size * 3), new Float32Array(size * size * 3)];
  for (const c of charts) {
    const n = c.tw * c.th, ok = new Uint8Array(n);
    for (let i = 0; i < n; i++) ok[i] = buried(q + i) ? 0 : 1;
    [day, eve].forEach((src, which) => {
      let cur = src.slice(q * 3, (q + n) * 3), valid = ok.slice();
      const pass = (fill) => {
        const nx = cur.slice(), nv = valid.slice();
        for (let y = 0; y < c.th; y++) for (let x = 0; x < c.tw; x++) {
          const i = y * c.tw + x; if (fill && valid[i]) continue;
          let s = 0; const a = [0, 0, 0];
          for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
            const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= c.tw || Y >= c.th) continue;
            const j = Y * c.tw + X; if (!valid[j]) continue;
            const w = (u ? 1 : 2) * (v ? 1 : 2); s += w; for (let k = 0; k < 3; k++) a[k] += cur[j * 3 + k] * w;
          }
          if (s) { for (let k = 0; k < 3; k++) nx[i * 3 + k] = a[k] / s; nv[i] = 1; }
        }
        cur = nx; valid = nv;
      };
      pass(false); pass(false);
      for (let k = 0; k < 40 && valid.includes(0); k++) pass(true);
      for (let y = -1; y <= c.th; y++) for (let x = -1; x <= c.tw; x++) {
        const j = Math.min(c.th - 1, Math.max(0, y)) * c.tw + Math.min(c.tw - 1, Math.max(0, x)), o = ((c.py + y) * size + c.px + x) * 3;
        for (let k = 0; k < 3; k++) atlas[which][o + k] = cur[j * 3 + k];
      }
    });
    q += n;
  }
  const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  const pct = (arr, p) => { const s = Float32Array.from(arr.filter((_, i) => i % 7 === 0)).sort(); return s[Math.floor(s.length * p)]; };
  const scale = [Math.min(12, Math.max(...[pct(day, 0.998)])), Math.min(7, pct(eve, 0.998))];
  const enc = (v, s) => Math.max(0, Math.min(255, Math.round(255 * toSrgb(Math.min(1, v / s)))));
  await Promise.all(["day", "eve"].map((name, w) => sharp(Buffer.from(Uint8Array.from(atlas[w], (v) => enc(v, scale[w]))), { raw: { width: size, height: size, channels: 3 } }).webp({ lossless: true, effort: 6 }).toFile(`public/flats/${plan.id}-${name}.webp`)));

  /* Which rooms can be seen from which, so a walk only draws what is in view. The last two
     groups are the balconies and whatever sits inside a wall line. */
  const rooms = plan.rooms, OUT = rooms.length, ALWAYS = OUT + 1;
  const solid = getWalls(plan).flatMap((w) => { const out = []; let p = w.from; const put = (a, b) => b > a && out.push(w.axis === "x" ? [a, w.at - 0.03, b, w.at + 0.03] : [w.at - 0.03, a, w.at + 0.03, b]); for (const o of w.openings) { put(p, o.from); p = o.to; } put(p, w.to); return out; });
  const thick = getWalls(plan).map((w) => (w.axis === "x" ? [w.from, w.at - w.t / 2 + 0.004, w.to, w.at + w.t / 2 - 0.004] : [w.at - w.t / 2 + 0.004, w.from, w.at + w.t / 2 - 0.004, w.to]));
  const clear = (ax, az, bx, bz) => !solid.some(([x0, z0, x1, z1]) => { let lo = 0, hi = 1; for (const [o, d, a, b] of [[ax, bx - ax, x0, x1], [az, bz - az, z0, z1]]) { if (Math.abs(d) < 1e-9) { if (o < a || o > b) return false; continue; } const t0 = (a - o) / d, t1 = (b - o) / d; lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1)); } return lo < hi; });
  const cells = [...rooms.map((r) => [r]), plan.balconies];
  const vis = cells.map((_, i) => [i, ALWAYS]);
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) {
    if (rooms[i]?.kind === "core" || rooms[j]?.kind === "core") continue;
    const spot = (l) => { const r = l[Math.floor(Math.random() * l.length)]; return [r.x0 + Math.random() * (r.x1 - r.x0), r.z0 + Math.random() * (r.z1 - r.z0)]; };
    for (let k = 0; k < 9000; k++) if (clear(...spot(cells[i]), ...spot(cells[j]))) { vis[i].push(j); vis[j].push(i); break; }
  }
  const groupOf = (m, i) => {
    const c = [0, 2].map((k) => (m.position[m.index[i] * 3 + k] + m.position[m.index[i + 1] * 3 + k] + m.position[m.index[i + 2] * 3 + k]) / 3 + m.normal[m.index[i] * 3 + k] * 0.012);
    if (thick.some((w) => c[0] > w[0] && c[0] < w[2] && c[1] > w[1] && c[1] < w[3])) return ALWAYS;
    const n = rooms.findIndex((r) => c[0] > r.x0 && c[0] < r.x1 && c[1] > r.z0 && c[1] < r.z1); return n < 0 ? OUT : n;
  };

  // Pack geometry: meshopt-compressed streams behind a JSON header.
  const chunks = []; let off = 0; const head = { scale, vis, meshes: [] };
  const put = (buf) => { chunks.push(buf); const r = [off, buf.length]; off += buf.length; return r; };
  const vtx = (arr, stride) => put(MeshoptEncoder.encodeVertexBuffer(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), arr.byteLength / stride, stride));
  const pack = (mat, m, gi) => {
    const n = m.position.length / 3, e = { mat, count: n, indices: m.index.length };
    const P = new Int16Array(n * 4), Nn = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { P[i * 4 + k] = Math.round(m.position[i * 3 + k] * 1000); Nn[i * 4 + k] = Math.round(m.normal[i * 3 + k] * 127); }
    e.position = vtx(P, 8); e.normal = vtx(Nn, 4); e.uv = vtx(Float32Array.from(m.uv), 8);
    if (m.uv1) e.uv1 = vtx(Float32Array.from(m.uv1), 8);
    if (gi !== undefined) [day, eve].forEach((src, w) => { const g = new Uint8Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) g[i * 4 + k] = Math.round(255 * Math.sqrt(Math.min(1, src[(gi + i) * 3 + k] / scale[w]))); e[w ? "eve" : "day"] = vtx(g, 4); });
    // Triangles are kept together by room.
    const tris = Array.from({ length: m.index.length / 3 }, (_, i) => [groupOf(m, i * 3), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    e.rooms = []; tris.forEach(([g], i) => { const l = e.rooms.at(-1); if (l?.[0] === g) l[2] += 3; else e.rooms.push([g, i * 3, 3]); });
    m.index = tris.flatMap(([, i]) => [m.index[i * 3], m.index[i * 3 + 1], m.index[i * 3 + 2]]);
    e.index = put(MeshoptEncoder.encodeIndexBuffer(new Uint8Array(Uint32Array.from(m.index).buffer), m.index.length, 4));
    head.meshes.push(e);
  };
  for (const [mat, m] of shell.meshes) pack(mat, m);
  q = texels;
  for (const [mat, m] of furn) { pack(mat, m, q); q += m.position.length / 3; }
  let h = Buffer.from(JSON.stringify(head)); h = Buffer.concat([h, Buffer.alloc((4 - (h.length % 4)) % 4, 32)]);
  const len = Buffer.alloc(4); len.writeUInt32LE(h.length);
  const file = Buffer.concat([len, h, ...chunks]);
  await writeFile(`public/flats/${plan.id}.bin`, file);
  console.log(`${plan.id}: done in ${((Date.now() - t0) / 1000).toFixed(0)}s, ${(file.length / 1e6).toFixed(2)} MB, scale ${scale.map((s) => s.toFixed(2))}, ${furn.size} materials`);
}
