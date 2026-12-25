/**
 * Path-traces the tower for the hero photograph.
 *
 *   node scripts/render-tower.mjs [samples] [pixels per metre] [storeys|base]
 *   node scripts/render-tower.mjs [samples] [picture width] drone [frames, e.g. 0,15,30]
 *
 * The camera is parallel, so every group of four storeys repeats exactly. Only a short
 * tower (lobby, six storeys, roof) is rendered; make-hero.mjs stacks it to 22 floors.
 * Writes .work/tower/storeys.png and base.png with transparent surroundings. The drone frames
 * use the whole tower in true perspective, and also keep distances (.work/drone/tower-<frame>).
 */
import { Worker, isMainThread, workerData, parentPort } from "node:worker_threads";
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { buildBvh, traverse } from "./bvh.mjs";
import { existsSync } from "node:fs";
import { CAM, droneView, H, KEYS, LOBBY, STOREYS as SHORT, VIEW } from "./tower-camera.mjs";

const DRONE = process.argv[4] === "drone", STOREYS = DRONE ? 22 : SHORT;
const SUN = norm([-0.75, 0.55, 0.6]);
const SUN_E = [0.05, 0.065, 0.11]; // moon through cloud
const LAMP = [1, 0.7, 0.4];

function norm(a) { const l = Math.hypot(...a); return a.map((v) => v / l); }

/* Materials: albedo, then flags. */
const MAT = [];
const mat = (name, rgb, o = {}) => (MAT.push({ name, rgb, ...o }), MAT.length - 1);
const M = {
  stone: mat("stone", [0.8, 0.78, 0.73], { grain: 0.1 }), soffit: mat("soffit", [0.78, 0.74, 0.68]), deck: mat("deck", [0.42, 0.3, 0.2]),
  bronze: mat("bronze", [0.16, 0.11, 0.07], { gloss: 0.25 }), frame: mat("frame", [0.07, 0.06, 0.05]), plinth: mat("plinth", [0.55, 0.52, 0.47], { grain: 0.14 }),
  leafA: mat("leafA", [0.1, 0.23, 0.05], { leaf: 1 }), leafB: mat("leafB", [0.17, 0.31, 0.07], { leaf: 1 }), leafC: mat("leafC", [0.06, 0.16, 0.05], { leaf: 1 }), bloom: mat("bloom", [0.72, 0.08, 0.22], { leaf: 1 }),
  bark: mat("bark", [0.18, 0.13, 0.09]), grass: mat("grass", [0.12, 0.2, 0.06], { ground: 1 }),
  wall: mat("wall", [0.78, 0.72, 0.62], { room: 1 }), ceil: mat("ceil", [0.8, 0.77, 0.7], { room: 1 }), wood: mat("wood", [0.36, 0.25, 0.16], { room: 1 }), curtain: mat("curtain", [0.82, 0.79, 0.73], { room: 1 }),
  sofa: mat("sofa", [0.55, 0.5, 0.42], { room: 1 }), green: mat("green", [0.07, 0.2, 0.15], { room: 1 }), art: mat("art", [0.5, 0.16, 0.2], { room: 1 }), dark: mat("dark", [0.12, 0.09, 0.07], { room: 1 }),
  glow: mat("glow", [1, 1, 1], { emit: [7, 4.9, 2.9] }), cove: mat("cove", [1, 1, 1], { emit: [3.4, 2.2, 1.15], wash: 1 }),
};

/* ---------- worker ---------- */
if (!isMainThread) {
  const { scene: S, glass: G, env, mats, sun, sunE, views, of } = workerData;
  let seed = 7919 * (workerData.n + 1);
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const cell = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const noise = (x, y, z) => {
    const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z); let u = x - a, v = y - b, w = z - c; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w);
    const l = (p, q, t) => p + (q - p) * t;
    return l(l(l(cell(a, b, c), cell(a + 1, b, c), u), l(cell(a, b + 1, c), cell(a + 1, b + 1, c), u), v), l(l(cell(a, b, c + 1), cell(a + 1, b, c + 1), u), l(cell(a, b + 1, c + 1), cell(a + 1, b + 1, c + 1), u), v), w);
  };
  const sky = (d, out) => {
    // The panorama is turned so the lake lies behind the tower.
    let u = Math.atan2(d[0], -d[2]) / (2 * Math.PI) + 0.82; u -= Math.floor(u);
    const v = Math.acos(Math.max(-1, Math.min(1, d[1]))) / Math.PI;
    const i = (Math.min(env.h - 1, Math.floor(v * env.h)) * env.w + Math.min(env.w - 1, Math.floor(u * env.w))) * 3;
    out[0] = env.data[i]; out[1] = env.data[i + 1]; out[2] = env.data[i + 2];
  };
  const c = [0, 0, 0];
  for (const view of views) for (let y = workerData.n; y < view.h; y += of) {
    const { w: PW, spp, scale, x0, y1 } = view, [R, U, F] = view.axes ?? [], far = new Float32Array(PW).fill(9000);
    const out = new Float32Array(PW * 10); // colour 3, alpha, albedo 3, normal 3
    for (let px = 0; px < PW; px++) {
      const o10 = px * 10;
      for (let s = 0; s < spp; s++) {
        const sx = x0 + (px + rnd()) / scale, sy = y1 - (y + rnd()) / scale;
        const o = view.eye ? [...view.eye] : [R[0] * sx + U[0] * sy - F[0] * 120, R[1] * sx + U[1] * sy - F[1] * 120, R[2] * sx + U[2] * sy - F[2] * 120];
        let d = view.eye ? [view.f[0] * view.d + view.r[0] * sx, sy - view.eye[1], view.f[1] * view.d + view.r[1] * sx] : [F[0], F[1], F[2]], tr = 1, tg = 1, tb = 1, r = 0, g = 0, b = 0, first = true, seen = 1;
        if (view.eye) { const l = Math.hypot(...d); for (let a = 0; a < 3; a++) d[a] = (d[a] || 1e-9) / l; }
        for (let depth = 0; depth < 5; depth++) {
          const hit = traverse(S, o[0], o[1], o[2], d[0], d[1], d[2], 1e6, false), t = S.t, hu = S.u, hv = S.v;
          const gh = traverse(G, o[0], o[1], o[2], d[0], d[1], d[2], hit < 0 ? 1e6 : t, false);
          if (gh >= 0) {
            const k = gh * 3, n = [G.nrm[k], G.nrm[k + 1], G.nrm[k + 2]];
            const cos = d[0] * n[0] + d[1] * n[1] + d[2] * n[2], f = 0.07 + 0.93 * (1 - Math.abs(cos)) ** 5;
            for (let a = 0; a < 3; a++) o[a] += d[a] * G.t;
            if (rnd() < f) { for (let a = 0; a < 3; a++) d[a] -= 2 * cos * n[a]; if (first) { out[o10 + 4] += 0.5; out[o10 + 5] += 0.5; out[o10 + 6] += 0.5; first = false; } }
            else { tr *= 0.92; tg *= 0.9; tb *= 0.85; }
            for (let a = 0; a < 3; a++) o[a] += d[a] * 1e-3;
            continue;
          }
          if (hit < 0) { if (first) seen = 0; else { sky(d, c); r += tr * c[0]; g += tg * c[1]; b += tb * c[2]; } break; }
          const m = mats[S.mat[hit]];
          if (first && m.ground) { seen = 0; break; }
          for (let a = 0; a < 3; a++) o[a] += d[a] * t;
          if (first && view.eye) far[px] = Math.min(far[px], Math.hypot(o[0] - view.eye[0], o[1] - view.eye[1], o[2] - view.eye[2]));
          // Lamps are seen, but rooms get their light from the term below: chance hits only make sparkles.
          if (m.emit) { if (first) { r += tr * m.emit[0]; g += tg * m.emit[1]; b += tb * m.emit[2]; } if (first) { out[o10 + 4] += 1; out[o10 + 5] += 1; out[o10 + 6] += 1; } else if (m.wash) { r += tr * Math.min(2, m.emit[0]); g += tg * Math.min(1.3, m.emit[1]); b += tb * Math.min(0.7, m.emit[2]); } break; }
          const k = hit * 9, hw = 1 - hu - hv;
          let nx = S.nrm[k] * hw + S.nrm[k + 3] * hu + S.nrm[k + 6] * hv, ny = S.nrm[k + 1] * hw + S.nrm[k + 4] * hu + S.nrm[k + 7] * hv, nz = S.nrm[k + 2] * hw + S.nrm[k + 5] * hu + S.nrm[k + 8] * hv;
          const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          if (nx * d[0] + ny * d[1] + nz * d[2] > 0) { nx = -nx; ny = -ny; nz = -nz; }
          let [ar, ag, ab] = m.rgb;
          if (m.grain) { const q = 1 + m.grain * (noise(o[0] * 0.9, o[1] * 0.35, o[2] * 0.9) + 0.6 * noise(o[0] * 7, o[1] * 2, o[2] * 7) - 1); ar *= q; ag *= q; ab *= q; }
          if (m.leaf) { const q = 0.6 + 0.8 * cell(hit >> 1, 3, 5); ar *= q; ag *= q; ab *= q; }
          if (first) { out[o10 + 4] += ar; out[o10 + 5] += ag; out[o10 + 6] += ab; out[o10 + 7] += nx; out[o10 + 8] += ny; out[o10 + 9] += nz; first = false; }
          for (let a = 0; a < 3; a++) o[a] -= d[a] * 2e-3;
          if (m.gloss && rnd() < m.gloss) { const q = 2 * (d[0] * nx + d[1] * ny + d[2] * nz); d = [d[0] - q * nx, d[1] - q * ny, d[2] - q * nz]; tr *= 0.9; tg *= 0.68; tb *= 0.45; continue; }
          tr *= ar; tg *= ag; tb *= ab;
          if (m.room) { const l = S.lamp[hit] * (0.5 + 0.5 * Math.max(0, ny)) ; r += tr * l * 1; g += tg * l * 0.8; b += tb * l * 0.58; }
          // Downlights under each terrace wash the soffit, and the slab edges catch the glow.
          if (m.name === "soffit") { r += tr * 0.5; g += tg * 0.35; b += tb * 0.19; }
          else if ((m.name === "stone" || m.name === "deck" || m.name === "plinth") && !S.lamp[hit]) { const l = m.name === "stone" ? 0.13 + 0.06 * noise(o[0] * 0.3, o[1] * 0.2, o[2] * 0.3) : 0.2; r += tr * l; g += tg * l * 0.76; b += tb * l * 0.5; }
          // Small spotlights in the planters and under the garden trees.
          if (m.leaf || m.name === "bark") { const l = (o[1] < 6 ? 1.5 * Math.exp(-Math.max(0, o[1] + 1) / 3) * (0.05 + 1.5 * Math.max(0, noise(o[0] * 0.3, 4, o[2] * 0.3) - 0.25)) : 0.2) * (0.6 - 0.4 * ny); r += tr * l; g += tg * l * 0.6; b += tb * l * 0.34; }
          // Leaves let some light through.
          let side = 1;
          let ndl = nx * sun[0] + ny * sun[1] + nz * sun[2];
          if (m.leaf) { if (ndl < 0) { ndl *= -0.55; side = -1; } }
          if (ndl > 0) {
            const e = side < 0 ? 6e-3 : 0;
            const jx = sun[0] + (rnd() - 0.5) * 0.02, jy = sun[1] + (rnd() - 0.5) * 0.02, jz = sun[2] + (rnd() - 0.5) * 0.02;
            if (traverse(S, o[0] - nx * e, o[1] - ny * e, o[2] - nz * e, jx, jy, jz, 200, true) < 0) { r += tr * sunE[0] * ndl * 0.3183; g += tg * sunE[1] * ndl * 0.3183; b += tb * sunE[2] * ndl * 0.3183; }
          }
          if (depth > 1) { const p = Math.max(tr, tg, tb, 0.1); if (rnd() > p) break; tr /= p; tg /= p; tb /= p; }
          if (m.leaf && rnd() < 0.3) { nx = -nx; ny = -ny; nz = -nz; for (let a = 0; a < 3; a++) o[a] += d[a] * 5e-3; }
          const u1 = 2 * Math.PI * rnd(), u2 = rnd(), rr = Math.sqrt(u2), zz = Math.sqrt(1 - u2);
          const h = Math.abs(nx) > 0.6 ? [0, 1, 0] : [1, 0, 0];
          let ax = h[1] * nz - h[2] * ny, ay = h[2] * nx - h[0] * nz, az = h[0] * ny - h[1] * nx; const al = Math.hypot(ax, ay, az); ax /= al; ay /= al; az /= al;
          const bx = ny * az - nz * ay, by = nz * ax - nx * az, bz = nx * ay - ny * ax, cu = Math.cos(u1) * rr, sv = Math.sin(u1) * rr;
          d = [ax * cu + bx * sv + nx * zz, ay * cu + by * sv + ny * zz, az * cu + bz * sv + nz * zz];
        }
        // Clamp keeps single bright paths from leaving sparkles.
        if (seen) { out[o10] += Math.min(r, 6); out[o10 + 1] += Math.min(g, 6); out[o10 + 2] += Math.min(b, 6); out[o10 + 3] += 1; }
      }
      const a = Math.max(1, out[o10 + 3]);
      for (const k of [0, 1, 2, 4, 5, 6, 7, 8, 9]) out[o10 + k] /= a;
      out[o10 + 3] /= spp;
    }
    parentPort.postMessage({ frame: view.frame, y, out, far }, [out.buffer, far.buffer]);
  }
  process.exit(0);
}

/* ---------- the building ---------- */
const pos = [], nrm = [], matOf = [], lampOf = [], gpos = [], gnrm = [];
let seed = 11;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
let lamp = 0;
function tri(m, a, b, c, na, nb, nc) {
  if (!na) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; na = nb = nc = norm([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]); }
  pos.push(...a, ...b, ...c); nrm.push(...na, ...nb, ...nc); matOf.push(m); lampOf.push(lamp);
}
const quad = (m, a, b, c, d) => { tri(m, a, b, c); tri(m, a, c, d); };
/** Box given by centre, half sizes and a turn about the vertical. */
function box(m, x, y, z, hx, hy, hz, turn = 0) {
  const s = Math.sin(turn), c = Math.cos(turn);
  const p = (i, j, k) => [x + i * hx * c + k * hz * s, y + j * hy, z - i * hx * s + k * hz * c];
  for (const [a, b, d, e] of [[[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]]) quad(m, p(...a), p(...b), p(...d), p(...e));
}
/** Rounded-rectangle outline sampled by length: point, outward normal, distance along it. */
const [WX, DZ, CR] = [12, 7.5, 4.2];
const OUT = [];
{
  const add = (x, z, nx, nz) => OUT.push({ x, z, nx, nz });
  const line = (x0, z0, x1, z1, nx, nz) => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.25); for (let i = 0; i < n; i++) add(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, nx, nz); };
  const arc = (cx, cz, a0) => { for (let i = 0; i < 26; i++) { const a = a0 + ((Math.PI / 2) * i) / 26; add(cx + Math.cos(a) * CR, cz + Math.sin(a) * CR, Math.cos(a), Math.sin(a)); } };
  const X = WX - CR, Z = DZ - CR;
  line(X, DZ, -X, DZ, 0, 1); arc(-X, Z, Math.PI / 2); line(-WX, Z, -WX, -Z, -1, 0); arc(-X, -Z, Math.PI); line(-X, -DZ, X, -DZ, 0, -1); arc(X, -Z, 1.5 * Math.PI); line(WX, -Z, WX, Z, 1, 0); arc(X, Z, 0);
}
const N = OUT.length;
let L = 0; for (let i = 0; i < N; i++) { OUT[i].s = L; const q = OUT[(i + 1) % N]; L += Math.hypot(q.x - OUT[i].x, q.z - OUT[i].z); }
const at = (i, off) => { const p = OUT[((i % N) + N) % N]; return [p.x + p.nx * off, p.z + p.nz * off]; };
/** Balcony depth: a slow wave round the building that drifts from storey to storey. */
const PHASE = [0, 1.05, 2.1, 1.05];
const wave = (i, st) => Math.sin((OUT[((i % N) + N) % N].s / L) * 2 * Math.PI * 6 + PHASE[((st % 4) + 4) % 4]);
const reach = (i, st) => 1.75 + 0.85 * wave(i, st);

/** A slab with a softly rounded nose. */
function slab(y, off, thick = 0.4) {
  const prof = [[-0.16, 0], [-0.04, 0.05], [0, 0.14], [0, thick - 0.1], [-0.03, thick - 0.03], [-0.1, thick]];
  for (let i = 0; i < N; i++) {
    const j = i + 1, a = OUT[i], b = OUT[j % N], oa = off(i), ob = off(j);
    // The wave tilts the edge, so take the normal from the true outline.
    const side = (k) => { const p = at(k - 1, off(k - 1)), q = at(k + 1, off(k + 1)); const n = norm([p[1] - q[1], 0, q[0] - p[0]]); const o = OUT[((k % N) + N) % N]; return n[0] * o.nx + n[2] * o.nz < 0 ? [-n[0], 0, -n[2]] : n; };
    const na = side(i), nb = side(j);
    for (let k = 0; k < prof.length - 1; k++) {
      const [p0, h0] = prof[k], [p1, h1] = prof[k + 1], up = [-0.8, -0.35, 0, 0.35, 0.9], t = up[k];
      const P = (e, n, o, p, h) => [e.x + e.nx * o + n[0] * p, y + h, e.z + e.nz * o + n[2] * p];
      const A = P(a, na, oa, p0, h0), B = P(b, nb, ob, p0, h0), C = P(b, nb, ob, p1, h1), D = P(a, na, oa, p1, h1);
      const n1 = norm([na[0], t, na[2]]), n2 = norm([nb[0], t, nb[2]]);
      tri(M.stone, A, B, C, n1, n2, n2); tri(M.stone, A, C, D, n1, n2, n1);
    }
    const [ax, az] = at(i, oa - 0.1), [bx, bz] = at(j, ob - 0.1);
    tri(M.deck, [0, y + thick, 0], [ax, y + thick, az], [bx, y + thick, bz]);
    tri(M.soffit, [0, y, 0], [ax, y, az], [bx, y, bz]);
    // A line of light tucked under the slab, above the glass.
    if (oa > 0.7 && ob > 0.7) { const g0 = at(i, 0.5), g1 = at(j, 0.5), g2 = at(j, 0.56), g3 = at(i, 0.56); quad(M.cove, [g0[0], y - 0.004, g0[1]], [g1[0], y - 0.004, g1[1]], [g2[0], y - 0.004, g2[1]], [g3[0], y - 0.004, g3[1]]); }
  }
}
function leafAt(m, x, y, z, size) {
  const a = rnd() * 6.283, t = (rnd() - 0.5) * 2, u = [Math.cos(a), t * 0.6, Math.sin(a)], b = rnd() * 6.283, v = [Math.cos(b) * 0.6, 0.5 + rnd() * 0.6, Math.sin(b) * 0.6];
  const p = (s, q) => [x + u[0] * size * s + v[0] * size * q, y + u[1] * size * s + v[1] * size * q, z + u[2] * size * s + v[2] * size * q];
  quad(m, p(-0.32, 0), p(0, -0.7), p(0.32, 0), p(0, 0.75));
}
const LEAVES = [M.leafA, M.leafB, M.leafC];
/** Leaves crowd the outside of an uneven ball. */
function shrub(x, y, z, r, n, size, flower = 0, flat = 1) {
  const kind = LEAVES[Math.floor(rnd() * 3)];
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, c = rnd() * 2 - 1, s = Math.sqrt(1 - c * c), q = r * (0.55 + 0.5 * Math.sqrt(rnd())) * (0.85 + 0.25 * Math.sin(a * 3 + c * 4));
    leafAt(rnd() < flower ? M.bloom : rnd() < 0.75 ? kind : LEAVES[Math.floor(rnd() * 3)], x + Math.cos(a) * s * q, y + c * q * flat, z + Math.sin(a) * s * q, size * (0.7 + rnd() * 0.6));
  }
}
function tree(x, y, z, h, r, n, size) {
  box(M.bark, x, y + h * 0.35, z, 0.035 * h ** 0.6, h * 0.35, 0.035 * h ** 0.6);
  for (let k = 0; k < 7; k++) { const a = rnd() * 6.283, q = r * 0.62 * Math.sqrt(rnd()); shrub(x + Math.cos(a) * q, y + h - r * (0.75 + rnd() * 0.75), z + Math.sin(a) * q, r * (0.45 + rnd() * 0.25), Math.round(n / 7), size, 0, 0.8); }
}

function rooms(y, h, st) {
  const bays = 28, first = seed;
  const turnOver = (((st % 4) + 4) % 4) * 3;
  seed = 101 + turnOver * 977;
  const step = N / bays;
  let bright = 0;
  for (let b = 0; b < bays; b++) {
    const q = b + turnOver;
    if (b === 0 || q % 4 === 0) bright = rnd() < 0.72 ? 0.55 + rnd() * 0.75 : 0.025;
    lamp = bright;
    const i0 = Math.round(b * step), i1 = Math.round((b + 1) * step), mid = (i0 + i1) >> 1;
    const solid = b % 7 === 3;
    for (let i = i0; i < i1; i++) {
      const [ax, az] = at(i, 0), [bx, bz] = at(i + 1, 0);
      if (solid) { const [cx, cz] = at(i, 0.12), [dx, dz] = at(i + 1, 0.12); quad(M.stone, [cx, y, cz], [dx, y, dz], [dx, y + h, dz], [cx, y + h, cz]); }
      else {
        const n = OUT[i % N]; gpos.push(ax, y, az, bx, y, bz, bx, y + h, bz, ax, y, az, bx, y + h, bz, ax, y + h, az); gnrm.push(n.nx, 0, n.nz, n.nx, 0, n.nz);
        for (const [q, t] of [[y + 0.05, 0.05], [y + h - 0.06, 0.06]]) box(M.frame, (ax + bx) / 2, q, (az + bz) / 2, Math.hypot(bx - ax, bz - az) / 2, t, 0.06, Math.atan2(-(bz - az), bx - ax));
      }
      // Floor, ceiling and the wall at the back of the room.
      const [ex, ez] = at(i, -4.4), [fx, fz] = at(i + 1, -4.4);
      quad(M.wood, [ax, y + 0.01, az], [bx, y + 0.01, bz], [fx, y + 0.01, fz], [ex, y + 0.01, ez]);
      quad(M.ceil, [ax, y + h - 0.01, az], [bx, y + h - 0.01, bz], [fx, y + h - 0.01, fz], [ex, y + h - 0.01, ez]);
      quad(q % 4 === 1 ? M.wood : M.wall, [ex, y, ez], [fx, y, fz], [fx, y + h, fz], [ex, y + h, ez]);
    }
    const turn = Math.atan2(OUT[i0 % N].nx, OUT[i0 % N].nz), mt = Math.atan2(OUT[mid % N].nx, OUT[mid % N].nz);
    const [mx, mz] = at(i0, 0); box(M.frame, mx, y + h / 2, mz, 0.035, h / 2, 0.09, turn);
    if (q % 4 === 0) { const [px, pz] = at(i0, -2.2); box(M.wall, px, y + h / 2, pz, 0.08, h / 2, 2.1, turn); }
    if (!solid && (q % 4 === 0 || q % 4 === 3 || rnd() < 0.25)) {
      const from = q % 4 === 3 ? 0.45 : 0, len = 0.55;
      for (let k = 0; k < 14; k++) { const g = (q) => { const f = i0 + (i1 - i0) * (from + (len * q) / 14), i = Math.floor(f), o = -0.24 - 0.05 * (q % 2); const p = at(i, o), n = at(i + 1, o); return [p[0] + (n[0] - p[0]) * (f - i), p[1] + (n[1] - p[1]) * (f - i)]; }; const p = g(k), q = g(k + 1); quad(M.curtain, [p[0], y + 0.03, p[1]], [q[0], y + 0.03, q[1]], [q[0], y + h, q[1]], [p[0], y + h, p[1]]); }
    }
    if (bright > 0.5) for (const o of [-1, -2.6]) { const [lx, lz] = at(mid, o); box(M.glow, lx, y + h - 0.02, lz, 0.07, 0.012, 0.07, mt); }
    const kind = q % 4, [sx, sz] = at(mid, -1.9);
    if (kind === 1) { box(rnd() < 0.4 ? M.green : M.sofa, sx, y + 0.3, sz, 1.05, 0.24, 0.42, mt); box(M.sofa, ...(([a, c]) => [a, y + 0.62, c])(at(mid, -2.25)), 1.05, 0.3, 0.1, mt); }
    if (kind === 2) { const [ax, az] = at(mid, -4.32); box([M.art, M.green, M.dark, M.wood][(b >> 2) % 4], ax, y + 1.65, az, 0.6, 0.42, 0.03, mt); box(M.dark, ax, y + 0.4, az, 0.9, 0.35, 0.2, mt); const [lx, lz] = at(mid + 2, -1.6); box(M.glow, lx, y + 1.45, lz, 0.14, 0.13, 0.14, mt); box(M.dark, lx, y + 0.7, lz, 0.015, 0.66, 0.015); }
    if (kind === 3) { box(M.dark, sx, y + 0.74, sz, 0.8, 0.03, 0.45, mt); box(M.glow, sx, y + 1.95, sz, 0.2, 0.09, 0.2, mt); }
  }
  lamp = 0; seed = first;
}
function balcony(y, st) {
  const keep = seed; seed = 5003 + (((st % 4) + 4) % 4) * 613;
  const rail = (i) => at(i, reach(i, st) - 0.16);
  for (let i = 0; i < N; i++) {
    const [ax, az] = rail(i), [bx, bz] = rail(i + 1), len = Math.hypot(bx - ax, bz - az), t = Math.atan2(-(bz - az), bx - ax);
    box(M.bronze, (ax + bx) / 2, y + 1.08, (az + bz) / 2, len / 2 + 0.01, 0.025, 0.03, t); box(M.bronze, (ax + bx) / 2, y + 0.1, (az + bz) / 2, len / 2 + 0.01, 0.015, 0.015, t);
    for (let k = 0; k < 2; k++) box(M.bronze, ax + (bx - ax) * (k / 2), y + 0.58, az + (bz - az) * (k / 2), 0.009, 0.48, 0.009, t);
    // Planting gathers where the balcony is deepest.
    const w = wave(i, st);
    if (w > 0.35 && i % 3 === 0) {
      const [px, pz] = at(i, reach(i, st) - 0.52), r = 0.3 + 0.34 * rnd() * (0.6 + w * 0.5);
      box(M.stone, px, y + 0.2, pz, 0.38, 0.2, 0.2, t); shrub(px, y + 0.5 + r * 0.6, pz, r, 170, 0.12, rnd() < 0.3 ? 0.22 : 0.01);
    }
    if (w > 0.2 && rnd() < 0.5) {
      let [vx, vz] = at(i, reach(i, st) + 0.03); const n = 14 + Math.floor(rnd() * 26 * (0.4 + w)); let vy = y + 0.12;
      for (let k = 0; k < n; k++) { vy -= 0.04; vx += (rnd() - 0.5) * 0.05; vz += (rnd() - 0.5) * 0.05; leafAt(rnd() < 0.7 ? M.leafB : M.leafA, vx, vy, vz, 0.1); }
    }
    if (w > 0.985 && rnd() < 0.55) { const [px, pz] = at(i, reach(i, st) - 1); tree(px, y, pz, 2.1 + rnd() * 0.4, 0.75, 700, 0.13); }
    if (i % 40 === 20) { const [px, pz] = at(i, reach(i, st) - 1.15); box(M.sofa, px, y + 0.3, pz, 0.35, 0.2, 0.35, t); }
  }
  seed = keep;
}

function build(part) {
  const T = 0.4;
  for (let st = 0; st < STOREYS; st++) { const y = LOBBY + st * H; if (part === "base" && st > 1) break; slab(y, (i) => reach(i, st), T); rooms(y + T, H - T, st); balcony(y + T, st); }
  if (part === "storeys" || part === "drone") {
    // Roof: one more slab, a set-back pavilion, a pergola and a garden.
    const y = LOBBY + STOREYS * H;
    slab(y, (i) => reach(i, STOREYS)); balcony(y + T, STOREYS);
    for (let i = 0; i < N; i += 1) { const [ax, az] = at(i, -3.2), [bx, bz] = at(i + 1, -3.2), n = OUT[i]; if (Math.floor(i / 5) % 6 === 0) quad(M.stone, [ax, y + T, az], [bx, y + T, bz], [bx, y + 3.6, bz], [ax, y + 3.6, az]); else { gpos.push(ax, y + T, az, bx, y + T, bz, bx, y + 3.6, bz, ax, y + T, az, bx, y + 3.6, bz, ax, y + 3.6, az); gnrm.push(n.nx, 0, n.nz, n.nx, 0, n.nz); } if (i % 5 === 0) box(M.frame, ax, y + 2, az, 0.04, 1.6, 0.08, Math.atan2(n.nx, n.nz)); }
    lamp = 1.1; box(M.wall, 0, y + 2, 0, 5.4, 1.6, 1.6); lamp = 0;
    slab(y + 3.6, () => -1.6, 0.34);
    for (let i = 0; i < N; i += 13) { const [px, pz] = at(i, -1.95); box(M.bronze, px, y + 2, pz, 0.05, 1.6, 0.05); }
    box(M.stone, 1.5, y + 4.3, -1, 3, 0.4, 1.6); for (let k = 0; k < 40; k++) box(M.bronze, -1.4 + k * 0.149, y + 4.9, 0.6, 0.02, 0.75, 0.05);
    for (let i = 4; i < N; i += 17) { const [px, pz] = at(i, -0.7); tree(px, y + T, pz, 2.4 + rnd() * 1.1, 1, 1100, 0.15); }
    for (let i = 0; i < N; i += 6) { const [px, pz] = at(i, 0.9); shrub(px, y + 0.9, pz, 0.45, 220, 0.13, 0.05); }
  }
  if (part !== "storeys") {
    lamp = 1.5;
    for (let i = 0; i < N; i++) { const [ax, az] = at(i, -1.4), [bx, bz] = at(i + 1, -1.4), n = OUT[i]; gpos.push(ax, 0, az, bx, 0, bz, bx, LOBBY, bz, ax, 0, az, bx, LOBBY, bz, ax, LOBBY, az); gnrm.push(n.nx, 0, n.nz, n.nx, 0, n.nz); const [ex, ez] = at(i, -5), [fx, fz] = at(i + 1, -5); quad(M.wood, [ex, 0, ez], [fx, 0, fz], [fx, LOBBY, fz], [ex, LOBBY, ez]); quad(M.ceil, [ax, LOBBY - 0.02, az], [bx, LOBBY - 0.02, bz], [fx, LOBBY - 0.02, fz], [ex, LOBBY - 0.02, ez]); if (i % 7 === 0) box(M.frame, ax, LOBBY / 2, az, 0.04, LOBBY / 2, 0.1, Math.atan2(n.nx, n.nz)); if (i % 14 === 0) { const [gx, gz] = at(i, -3); box(M.glow, gx, 4.3, gz, 0.22, 0.22, 0.22); } }
    lamp = 0;
    for (let i = 5; i < N; i += 21) { const [cx, cz] = at(i, 1.1); for (let k = 0; k < 20; k++) { const p = (q, r) => [cx + Math.cos((q * Math.PI) / 10) * r, cz + Math.sin((q * Math.PI) / 10) * r], a = p(k, 0.34), b = p(k + 1, 0.34), c = p(k + 1, 0.52), d = p(k, 0.52); quad(M.stone, [a[0], 0, a[1]], [b[0], 0, b[1]], [c[0], LOBBY, c[1]], [d[0], LOBBY, d[1]]); } }
    if (part === "drone") {
      // The city render brings the ground and its trees; the tower only needs its border planting.
      for (let i = 0; i < N; i += 3) { const [x, z] = at(i, 4.6 + rnd() * 1.2); if (Math.abs(x) < 4 && z > 0) continue; shrub(x, 0.45, z, 0.55 + rnd() * 0.4, 260, 0.16, rnd() < 0.15 ? 0.1 : 0); }
      return;
    }
    box(M.plinth, 0, -0.5, 0, 17, 0.5, 12.5); box(M.stone, 0, -0.75, 13.4, 18, 0.12, 0.7);
    // Garden along the shore, laid out square to the camera: across, and towards it.
    const [ux, , uz] = CAM.axes[0], spot = (a, b) => [ux * a - uz * b, uz * a + ux * b];
    for (let k = 0; k < 40; k++) { const a = -25 + (50 * (k + rnd())) / 40, near = Math.abs(a) < 15, [x, z] = spot(a, near ? 19 + rnd() * 2 : -4 + rnd() * 20), h = near ? 2 + rnd() * 1.6 : 4.5 + rnd() * 5.5 * (1 - Math.abs(a) / 60); tree(x, -2.2, z, h, h * 0.38, near ? 1500 : 3800, near ? 0.16 : 0.25); }
    for (let k = 0; k < 230; k++) { const [x, z] = spot(-37 + (74 * k) / 230, 21 + rnd() * 1.2); shrub(x, -2.3 - 0.075 * 1.5 + rnd() * 0.3, z, 0.55 + rnd() * 0.55, 260, 0.16, rnd() < 0.15 ? 0.1 : 0); }
  }
  const [gx, , gz] = CAM.axes[0], G = (a, b) => [gx * a - gz * b, -2.2, gz * a + gx * b];
  quad(M.grass, G(-60, 17), G(60, 17), G(60, -60), G(-60, -60));
}

const pack = (p, n) => {
  const count = p.length / 9, order = new Uint32Array(count).map((_, i) => i), idx = new Uint32Array(count * 3).map((_, i) => i);
  const nodes = buildBvh(p, idx, order), t = new Float64Array(count * 9);
  order.forEach((o, i) => { for (let a = 0; a < 3; a++) { t[i * 9 + a] = p[o * 9 + a]; t[i * 9 + 3 + a] = p[o * 9 + 3 + a] - p[o * 9 + a]; t[i * 9 + 6 + a] = p[o * 9 + 6 + a] - p[o * 9 + a]; } });
  return { nodes, tri: t, order, n };
};
const shared = (a) => { const b = new a.constructor(new SharedArrayBuffer(a.byteLength)); b.set(a); return b; };

const spp = +(process.argv[2] ?? 48), scale = +(process.argv[3] ?? 44), only = process.argv[4];
await mkdir(".work/tower", { recursive: true });
const envW = 1024, envH = 512;
// Night sky over a lit city: dark above, a warm band at the horizon, street light from below.
const night = new Float32Array(envW * envH * 3);
for (let y = 0; y < envH; y++) { const e = Math.cos(((y + 0.5) / envH) * Math.PI), g = e > 0 ? Math.exp(-e * 5) : 0.75 * Math.exp(e * 1.2); for (let x = 0; x < envW; x++) night.set([0.007 + 0.075 * g, 0.011 + 0.054 * g, 0.026 + 0.044 * g], (y * envW + x) * 3); }
const env = { w: envW, h: envH, data: shared(night) };

for (const part of DRONE ? ["drone"] : ["storeys", "base"]) {
  if (only && only !== part) continue;
  const views = [];
  if (DRONE) {
    // Same pixel grid as the city frames, cut to the columns the tower can reach.
    const W = scale, per = W / (VIEW.x1 - VIEW.x0), c0 = Math.round((-30 - VIEW.x0) * per), c1 = Math.round((30 - VIEW.x0) * per), h = 2 * Math.round((W * (VIEW.y1 - VIEW.y0)) / (VIEW.x1 - VIEW.x0) / 2);
    for (const k of process.argv[5] ? process.argv[5].split(",").map(Number) : Array.from({ length: KEYS }, (_, i) => i)) if (process.argv[5] || !existsSync(`.work/drone/tower-${k}.png`)) views.push({ ...droneView(k / KEYS), frame: k, w: c1 - c0, h, spp, scale: per, x0: VIEW.x0 + c0 / per, left: c0 });
  } else { const v = CAM.views[part]; views.push({ ...v, axes: CAM.axes, spp, scale, w: Math.round((v.x1 - v.x0) * scale), h: Math.round((v.y1 - v.y0) * scale) }); }
  if (!views.length) continue;
  const t0 = Date.now();
  for (const a of [pos, nrm, matOf, lampOf, gpos, gnrm]) a.length = 0;
  seed = 11; build(part);
  const s = pack(pos), g = pack(gpos);
  const n9 = new Float32Array(pos.length), mm = new Uint8Array(matOf.length), ll = new Float32Array(matOf.length), gn = new Float32Array(gnrm.length);
  s.order.forEach((o, i) => { for (let k = 0; k < 9; k++) n9[i * 9 + k] = nrm[o * 9 + k]; mm[i] = matOf[o]; ll[i] = lampOf[o]; });
  g.order.forEach((o, i) => { for (let k = 0; k < 3; k++) gn[i * 3 + k] = gnrm[o * 3 + k]; });
  const scene = { nodes: shared(s.nodes), tri: shared(s.tri), nrm: shared(n9), mat: shared(mm), lamp: shared(ll) }, glass = { nodes: shared(g.nodes), tri: shared(g.tri), nrm: shared(gn) };
  const { w, h } = views[0], T = +(process.env.THREADS ?? 3), open = new Map(), saves = [];
  console.log(part, matOf.length, "triangles", `${w}x${h}`, "built in", ((Date.now() - t0) / 1000).toFixed(1));
  await Promise.all(Array.from({ length: T }, (_, n) => new Promise((ok, no) => {
    const k = new Worker(new URL(import.meta.url), { workerData: { scene, glass, env, mats: MAT, sun: SUN, sunE: SUN_E, views, of: T, n } });
    k.on("message", ({ frame, y, out, far }) => {
      if (!open.has(frame)) open.set(frame, { buf: new Float32Array(w * h * 10), depth: new Float32Array(w * h), left: h });
      const o = open.get(frame); o.buf.set(out, y * w * 10); o.depth.set(far, y * w);
      if (!--o.left) { open.delete(frame); saves.push(finish(o, views.find((v) => v.frame === frame))); }
    });
    k.on("error", no); k.on("exit", ok);
  })));
  await Promise.all(saves);

  /** Smooth the light, not the detail: divide out surface colour, filter where surfaces agree, multiply back. */
  async function finish({ buf, depth }, view) {
  let lit = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) lit[i * 3 + k] = buf[i * 10 + k] / (buf[i * 10 + 4 + k] + 0.02);
  for (const step of [1, 2]) {
    const next = new Float32Array(lit.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, a = i * 10; let sr = 0, sg = 0, sb = 0, sw = 0; const l0 = lit[i * 3 + 1];
      for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) {
        const X = x + p * step, Y = y + q * step; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const j = Y * w + X, b = j * 10; if (buf[b + 3] === 0) continue;
        const dn = (buf[a + 7] - buf[b + 7]) ** 2 + (buf[a + 8] - buf[b + 8]) ** 2 + (buf[a + 9] - buf[b + 9]) ** 2, da = (buf[a + 4] - buf[b + 4]) ** 2 + (buf[a + 5] - buf[b + 5]) ** 2 + (buf[a + 6] - buf[b + 6]) ** 2;
        const dl = (lit[j * 3 + 1] - l0) / (0.25 * l0 + 0.06);
        const W = Math.exp(-(p * p + q * q) / 4 - dn * 14 - da * 60 - dl * dl); sr += lit[j * 3] * W; sg += lit[j * 3 + 1] * W; sb += lit[j * 3 + 2] * W; sw += W;
      }
      if (sw > 0) { next[i * 3] = sr / sw; next[i * 3 + 1] = sg / sw; next[i * 3 + 2] = sb / sw; }
    }
    lit = next;
  }
  const px = Buffer.alloc(w * h * 4);
  const tone = (c) => { c = Math.max(0, c); const m = c < 0.6 ? c : 0.6 + 0.4 * (1 - Math.exp(-(c - 0.6) / 0.4)); return 255 * m ** (1 / 2.2); };
  for (let i = 0; i < w * h; i++) { for (let k = 0; k < 3; k++) px[i * 4 + k] = tone(1.5 * lit[i * 3 + k] * (buf[i * 10 + 4 + k] + 0.02)); px[i * 4 + 3] = 255 * buf[i * 10 + 3]; }
  const name = DRONE ? `.work/drone/tower-${view.frame}` : `.work/tower/${part}`;
  if (DRONE) await writeFile(`${name}.f32`, Buffer.from(depth.buffer));
  else await writeFile(`${name}.json`, JSON.stringify({ scale, spp, w, h, ...CAM.views[part] }));
  await sharp(px, { raw: { width: w, height: h, channels: 4 } }).png().toFile(`${name}.png`);
  console.log(part, view.frame ?? "", "done in", ((Date.now() - t0) / 1000).toFixed(0), "s");
  }
}
