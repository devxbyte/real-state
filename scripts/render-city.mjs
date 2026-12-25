/**
 * Draws the city around the tower: the hero backdrop and the views from the windows.
 *
 *   node scripts/render-city.mjs hero|low|high night|day [width] [samples]
 *   node scripts/render-city.mjs drone night [width] [samples] [frames, e.g. 0,15,30]
 *
 * Streets, blocks and buildings are generated from a seed, then ray cast. Windows show
 * rooms behind the glass, wet roads mirror the lights, and distance fades into city glow.
 * Writes .work/city/<view>-<time>.png, and for the drone .work/drone/city-<frame>.png with
 * its distances and a mask of whatever stands in front of the tower.
 */
import { Worker, isMainThread, workerData, parentPort } from "node:worker_threads";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import sharp from "sharp";
import { droneView, KEYS, VIEW } from "./tower-camera.mjs";

const S = 14; // floats per primitive: kind, cx, cz, cos, sin, hx, hz, y0, y1, building, r, g, b, extra
const B = 12; // floats per building: seed, style, storey, bay, glass, r, g, b, lit, x, z, shops
const WALL = 0, PLAIN = 1, LAMP = 2, TREE = 3, SLAB = 4;
const AVENUE = -58, BOULEVARD = 38, WIDE = 12, NARROW = 7;

const hash = (a, b = 0, c = 0) => { let h = Math.imul((a | 0) + 11, 374761393) ^ Math.imul((b | 0) + 7, 668265263) ^ Math.imul((c | 0) + 3, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------- worker: rays ---------- */
if (!isMainThread) {
  const { prim, bld, nodes, order, xs, zs, night, views, n: worker, of } = workerData;
  let seed = 7919 * (worker + 1);
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const noise = (x, y, z) => { const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z); let u = x - a, v = y - b, w = z - c; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w); const l = (p, q, t) => p + (q - p) * t; return l(l(l(hash(a, b, c), hash(a + 1, b, c), u), l(hash(a, b + 1, c), hash(a + 1, b + 1, c), u), v), l(l(hash(a, b, c + 1), hash(a + 1, b, c + 1), u), l(hash(a, b + 1, c + 1), hash(a + 1, b + 1, c + 1), u), v), w); };
  const fbm = (x, y, z, o = 4) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * noise(x, y, z); x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; } return s; };
  const SUN = (() => { const v = [-0.62, 0.5, 0.6], l = Math.hypot(...v); return v.map((q) => q / l); })();
  const stack = new Int32Array(96);
  const H = { t: 0, i: -1, nx: 0, ny: 0, nz: 0, u: 0, w: 0, in: 0 };
  /** Nearest primitive. `ghost` also sees the stand-in for our own tower. */
  function cast(ox, oy, oz, dx, dy, dz, tmax, any, ghost) {
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz; let sp = 0, best = tmax; H.i = -1; stack[sp++] = 0;
    while (sp) {
      const n = stack[--sp] * 8;
      const x1 = (nodes[n] - ox) * ix, x2 = (nodes[n + 3] - ox) * ix, y1 = (nodes[n + 1] - oy) * iy, y2 = (nodes[n + 4] - oy) * iy, z1 = (nodes[n + 2] - oz) * iz, z2 = (nodes[n + 5] - oz) * iz;
      const lo = Math.max(Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2), 0), hi = Math.min(Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2), best);
      if (lo > hi) continue;
      const a = nodes[n + 6], c = nodes[n + 7];
      if (!c) { stack[sp++] = a; stack[sp++] = n / 8 + 1; continue; }
      for (let q = a; q < a + c; q++) {
        const i = order[q], p = i * S, kind = prim[p]; if (prim[p + 13] === 9 && !ghost) continue;
        const cs = prim[p + 3], sn = prim[p + 4], rx = ox - prim[p + 1], rz = oz - prim[p + 2];
        const lx = rx * cs - rz * sn, lz = rx * sn + rz * cs, ex = dx * cs - dz * sn, ez = dx * sn + dz * cs, hx = prim[p + 5], hz = prim[p + 6], y0 = prim[p + 7], y1b = prim[p + 8];
        if (kind === TREE) {
          const cy = (y0 + y1b) / 2, hy = (y1b - y0) / 2, X = lx / hx, Y = (oy - cy) / hy, Z = lz / hz, A = ex / hx, Q = dy / hy, C = ez / hz;
          const aa = A * A + Q * Q + C * C, bb = X * A + Y * Q + Z * C, cc = X * X + Y * Y + Z * Z - 1, D = bb * bb - aa * cc; if (D <= 0) continue;
          const r = Math.sqrt(D);
          // Step through the crown until the ray meets a clump of leaves.
          const t0 = Math.max(1e-3, (-bb - r) / aa), t1 = (-bb + r) / aa; if (t1 < 0 || t0 > best) continue;
          let got = -1;
          for (let k = 0; k < 7; k++) { const t = t0 + ((t1 - t0) * (k + 0.5)) / 7, px = ox + dx * t, py = oy + dy * t, pz = oz + dz * t; const e = Math.hypot(X + A * t, Y + Q * t, Z + C * t); if (noise(px * 1.1, py * 1.1, pz * 1.1) * 0.6 + noise(px * 4.3, py * 4.3, pz * 4.3) * 0.4 > 0.36 + 0.4 * e * e) { got = t; break; } }
          if (got < 0 || got >= best) continue; if (any) return true;
          best = got; H.i = i; H.nx = (X + A * got); H.ny = (Y + Q * got); H.nz = (Z + C * got); continue;
        }
        const jx = 1 / ex, jz = 1 / ez, a1 = (-hx - lx) * jx, a2 = (hx - lx) * jx, b1 = (y0 - oy) * iy, b2 = (y1b - oy) * iy, c1 = (-hz - lz) * jz, c2 = (hz - lz) * jz;
        const ax = Math.min(a1, a2), by = Math.min(b1, b2), cz = Math.min(c1, c2), near = Math.max(ax, by, cz), far = Math.min(Math.max(a1, a2), Math.max(b1, b2), Math.max(c1, c2));
        if (near > far || near < 1e-3 || near >= best) continue; if (any) return true;
        best = near; H.i = i;
        if (near === ax) { const s = ex > 0 ? -1 : 1; H.nx = s * cs; H.ny = 0; H.nz = -s * sn; H.u = (lz + ez * near) * s + hz; H.w = hz * 2; H.in = Math.abs(ex); H.du = ez * s; H.face = s > 0 ? 1 : 2; }
        else if (near === cz) { const s = ez > 0 ? -1 : 1; H.nx = s * sn; H.ny = 0; H.nz = s * cs; H.u = -(lx + ex * near) * s + hx; H.w = hx * 2; H.in = Math.abs(ez); H.du = -ex * s; H.face = s > 0 ? 3 : 4; }
        else { H.nx = 0; H.ny = dy > 0 ? -1 : 1; H.nz = 0; }
      }
    }
    H.t = best; return H.i >= 0;
  }

  function sky(dx, dy, dz, o) {
    const e = Math.max(0, dy), az = Math.atan2(dx, dz);
    if (night) {
      // Low monsoon cloud, lit from beneath by the city.
      const s = 1 / (e + 0.16), cl = smooth(0.4, 0.72, fbm(dx * s * 1.7 + 4, 2.2, dz * s * 1.7, 5)), glow = Math.exp(-e * 5.2) * (0.8 + 0.2 * Math.sin(az * 2 + 1));
      o[0] = 0.0045 + 0.06 * glow + cl * (0.007 + 0.034 * glow); o[1] = 0.0085 + 0.043 * glow + cl * (0.007 + 0.024 * glow); o[2] = 0.024 + 0.052 * glow + cl * (0.011 + 0.018 * glow);
    } else {
      const s = 1 / (e + 0.14), cl = smooth(0.47, 0.74, fbm(dx * s * 1.1 + 9, 1.3, dz * s * 1.1, 6)), h = Math.exp(-e * 4.5);
      const a = [0.2 + 0.5 * h, 0.37 + 0.4 * h, 0.68 + 0.18 * h], sh = 0.8 + 0.25 * fbm(dx * s * 2 + 3, 5, dz * s * 2, 3);
      for (let k = 0; k < 3; k++) o[k] = a[k] * (1 - cl * 0.85) + [0.95, 0.95, 0.97][k] * sh * cl * 0.85;
    }
  }
  const near = (list, v) => { let b = 0, d = 1e9; for (let i = 0; i < list.length; i += 2) { const q = Math.abs(v - list[i]); if (q < d) { d = q; b = i; } } return b; };
  /** Light from the lamps along the closest streets, at ground level or a little above. */
  function lamps(x, y, z) {
    let e = 0;
    for (const [list, a, b] of [[xs, x, z], [zs, z, x]]) {
      const i = near(list, a), c = list[i], w = list[i + 1];
      for (const s of [-1, 1]) { const g = 26, b0 = Math.floor(b / g) * g; for (let k = 0; k < 2; k++) { const da = a - (c + s * (w - 1.6)), db = b - (b0 + k * g + (s > 0 ? 0 : 0)), dy = 7.6 - y, d2 = da * da + db * db + dy * dy; e += (dy > 0 ? dy : 1) / (d2 * Math.sqrt(d2)) * 42; } }
    }
    return Math.min(e, 0.95);
  }
  const LIGHT = [[1, 0.64, 0.32], [1, 0.75, 0.47], [1, 0.87, 0.68], [0.86, 0.95, 1]];
  const lightOf = (h) => LIGHT[h < 0.34 ? 0 : h < 0.66 ? 1 : h < 0.86 ? 2 : 3];

  /** Colour of a building face. Windows are looked into as small lit rooms. */
  function facade(b, px, py, pz, dy, dist, o) {
    const id = bld[b], style = bld[b + 1], fh = bld[b + 2], bw = bld[b + 3], frac = bld[b + 4], lit = bld[b + 8], shops = bld[b + 11];
    const n = Math.max(1, Math.round(H.w / bw)), w = H.w / n, i = Math.min(n - 1, Math.floor(H.u / w)), u = H.u / w - i, face = H.face;
    const grain = dist < 700 ? 0.8 + 0.24 * noise(px * 0.3, py * 0.12, pz * 0.3) + 0.16 * noise(px * 2.1, py * 0.5, pz * 2.1) : 1;
    const streak = dist < 300 ? 1 - 0.18 * smooth(0.55, 0.85, noise(H.u * 1.7, py * 0.05, id * 99)) : 1;
    const street = lamps(px, Math.min(py, 7), pz) * Math.exp(-Math.max(0, py - 4) / 7);
    const amb = night ? [0.0075, 0.0095, 0.018] : [0.42, 0.5, 0.62];
    const low = 0.55 + 0.45 * smooth(0, 26, py);
    let e0, e1, e2;
    if (night) { const st = 0.004 + street * 0.5 + 0.035 * Math.exp(-py / 11); e0 = amb[0] * low + st * 1; e1 = amb[1] * low + st * 0.7; e2 = amb[2] * low + st * 0.42; }
    else {
      const c = H.nx * SUN[0] + H.nz * SUN[2]; const keep = { ...H };
      const s = c > 0 && !cast(px + H.nx * 0.02, py, pz + H.nz * 0.02, SUN[0], SUN[1], SUN[2], 500, true, true) ? c : 0; Object.assign(H, keep);
      e0 = amb[0] * low + 1.5 * s; e1 = amb[1] * low + 1.36 * s; e2 = amb[2] * low + 1.12 * s;
    }
    const bay = hash(id * 1e4, i, face + 40), band = style !== 1 && py > 4.2 && dist < 900 ? ((py - 4.2) % fh < 0.22 ? 1.25 : 1) * (bay < 0.26 ? 0.5 : bay > 0.8 ? 1.3 : 1) * (style === 2 && u < 0.03 && dist < 260 ? 0.45 : 1) : 1;
    const wall = () => { const g = grain * streak * band; o[0] = bld[b + 5] * g * e0; o[1] = bld[b + 6] * g * e1; o[2] = bld[b + 7] * g * e2; };
    // Shops and lobbies along the pavement.
    if (py < 4.2) {
      if (!shops) { wall(); if (py > 3.9) { o[0] *= 0.7; o[1] *= 0.7; o[2] *= 0.7; } return; }
      const m = Math.max(1, Math.round(H.w / 5)), sw = H.w / m, k = Math.floor(H.u / sw), v = H.u / sw - k, h = hash(id * 1e4, k, face), open = h < 0.72;
      if (v < 0.04 || v > 0.96) { wall(); return; }
      if (py > 3) {
        const c = [[0.9, 0.12, 0.08], [0.08, 0.3, 0.85], [0.95, 0.75, 0.12], [0.1, 0.55, 0.28], [0.95, 0.92, 0.85], [0.9, 0.35, 0.06]][Math.floor(hash(id * 1e4, k, 9) * 6)], g = night ? (open ? 0.75 : 0.05) : 0.4;
        const mark = v > 0.16 && v < 0.84 && py > 3.25 && py < 3.78 && noise(H.u * 5.5, py * 3.5, id * 77) > 0.52 ? 1 : 0;
        for (let q = 0; q < 3; q++) o[q] = (c[q] * (1 - mark) + mark * 0.95) * g; return;
      }
      if (!open) { const r = 0.24 + 0.05 * (Math.sin(py * 42) > 0 ? 1 : 0); o[0] = r * e0; o[1] = r * e1; o[2] = r * e2; return; }
      const c = lightOf(hash(id * 1e4, k, 5) * 0.5 + 0.5), goods = 0.45 + 0.75 * noise(H.u * 3.1, py * 3.6, id * 31 + k), r = (night ? 1.25 : 0.2) * goods * (0.6 + 0.4 * (py / 3));
      const tint = noise(H.u * 1.3, py * 1.1, id * 13); o[0] = c[0] * r * (0.8 + 0.4 * tint); o[1] = c[1] * r; o[2] = c[2] * r * (1.2 - 0.4 * tint); return;
    }
    const f = Math.floor((py - 4.2) / fh), v = (py - 4.2) / fh - f;
    const sill = style === 1 ? 0.05 : style === 2 ? 0.34 : 0.2, head = style === 1 ? 0.93 : 0.84, side = (1 - frac) / 2;
    const stair = style !== 1 && n > 4 && i === Math.floor(hash(id * 1e4, face, 1) * n);
    const gu = stair ? 0.3 : side, inside = u > gu && u < 1 - gu && v > sill && v < head;
    if (!inside) { wall(); if (style === 1) { o[0] *= 0.5; o[1] *= 0.5; o[2] *= 0.55; } else if (dist < 400 && v > head && v < head + 0.03) { o[0] *= 0.55; o[1] *= 0.55; o[2] *= 0.55; } return; }
    const pu = (u - gu) / (1 - 2 * gu), pv = (v - sill) / (head - sill), fw = dist < 600 ? 0.05 / (w * (1 - 2 * gu)) : 0;
    if (pu < fw || pu > 1 - fw || Math.abs(pu - 0.5) < fw * 0.5 || pv < fw * 0.6 || pv > 1 - fw * 0.6) { o[0] = 0.06 * e0; o[1] = 0.06 * e1; o[2] = 0.065 * e2; return; }
    // Neighbouring bays share a room.
    const span = style === 1 ? 3 : hash(id * 1e4, f, 3) < 0.5 ? 1 : 2, room = Math.floor(i / span), h = hash(id * 1e4 + f, room, face), home = stair ? 0 : h;
    const on = home < lit * (style === 1 ? 0.55 + 0.9 * hash(id * 1e4, f, 8) : 1);
    let g0 = 0.006, g1 = 0.008, g2 = 0.014;
    if (!night) { g0 = 0.05; g1 = 0.055; g2 = 0.06; }
    if (on) {
      const c = lightOf(style === 1 ? 0.7 + 0.3 * hash(id * 1e4, f, 2) : hash(id * 1e4 + f, room, 12)), W = span * w, D = 3.6, din = Math.max(0.02, H.in), hu = H.u - room * span * w, hv = (py - 4.2) - f * fh;
      const tb = D / din, ts = H.du > 0 ? (W - hu) / H.du : H.du < 0 ? -hu / H.du : 1e9, tv = dy > 0 ? (fh - hv) / dy : dy < 0 ? -hv / dy : 1e9, t = Math.min(tb, ts, tv);
      const qx = hu + H.du * t, qy = hv + dy * t, qz = din * t;
      let a = 0.62;
      if (t === tv) a = dy > 0 ? 0.8 + 2.4 * Math.exp(-((qx - W / 2) ** 2 + (qz - D / 2) ** 2) * 5) : 0.3;
      else { a = 0.5 + 0.3 * (qy / fh); if (qy < 0.95 && hash(id * 1e4 + f, room, 20) < 0.8) a *= 0.32; else if (t === tb && qy > 1.3 && qy < 2.1 && Math.abs(qx - W * (0.3 + 0.4 * h)) < 0.45) a *= 0.4; }
      const ld = Math.hypot(qx - W / 2, qy - fh + 0.4, qz - D / 2); a *= 0.5 + 1.1 / (0.6 + ld);
      // Curtains, drawn or gathered.
      const cu = hash(id * 1e4 + f, room, 31), cover = style === 1 ? 0 : cu < 0.3 ? 1 : cu < 0.75 ? 0.24 : 0;
      const e = (H.u - room * span * w) / W; let tint = [1, 1, 1];
      if (cover === 1 || e < cover || e > 1 - cover) { const fold = 0.8 + 0.2 * Math.sin(H.u * 34 + Math.sin(H.u * 7) * 2); a = 0.62 * fold; tint = [[1, 0.92, 0.8], [1, 0.72, 0.55], [0.8, 0.9, 0.95], [1, 0.85, 0.5]][Math.floor(cu * 97) % 4]; }
      const k = (night ? 0.4 + 0.85 * hash(id * 1e4 + f, room, 40) ** 2 * 1.5 : 0.1) * a; g0 = c[0] * k * tint[0]; g1 = c[1] * k * tint[1]; g2 = c[2] * k * tint[2];
    } else if (stair && f % 1 === 0) { const k = night ? 0.32 : 0.05; g0 = k * 0.85; g1 = k * 0.93; g2 = k; }
    // Reflection in the glass.
    const fr = 0.05 + 0.5 * (1 - Math.min(1, H.in)) ** 4; const r = night ? 0.03 : 0.75;
    o[0] = g0 + fr * r * 0.9; o[1] = g1 + fr * r; o[2] = g2 + fr * r * 1.2;
  }

  let view, first = 0; // the frame in hand, and how far its primary ray went
  let front = 0; // samples that land on something standing before our plot
  const buf = [0, 0, 0], sk = [0, 0, 0];
  function radiance(ox, oy, oz, dx, dy, dz, o, depth) {
    const tg = dy < 0 ? -oy / dy : 1e9, reach = Math.min(tg, 7000), hit = cast(ox, oy, oz, dx, dy, dz, reach, false, depth > 0), t = hit ? H.t : tg;
    if (!hit && dy >= 0) { sky(dx, dy, dz, o); return; }
    if (!hit && tg > 7000) { sky(dx, 0.001, dz, o); return; }
    const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
    let r = 0, g = 0, b = 0;
    if (!depth) first = t;
    if (hit && !depth && (view.drone ? (x - ox) * view.f[0] + (z - oz) * view.f[1] < view.d - 17 : z > 26.5)) front++;
    if (hit) {
      const p = H.i * S, kind = prim[p];
      if (kind === LAMP) { const k = night ? 1 : prim[p + 13] === 5 ? 0 : 0.12; r = prim[p + 10] * k; g = prim[p + 11] * k; b = prim[p + 12] * k; if (!night && prim[p + 13] !== 5) { r += 0.3; g += 0.3; b += 0.3; } }
      else if (kind === WALL && H.ny === 0) { facade(prim[p + 9] * B, x, y, z, dy, t, buf); r = buf[0]; g = buf[1]; b = buf[2]; }
      else {
        // Roofs, tanks, balconies, trees.
        let nx = H.nx, ny = H.ny, nz = H.nz, a0 = prim[p + 10], a1 = prim[p + 11], a2 = prim[p + 12], leaf = kind === TREE;
        if (kind === WALL) { const k = 0.8 + 0.4 * noise(x * 0.4, 3, z * 0.4); a0 = 0.3 * k; a1 = 0.29 * k; a2 = 0.27 * k; }
        if (leaf) { const l = Math.hypot(nx, ny, nz) || 1, q = 0.45 + 1.1 * noise(x * 3.4, y * 3.4, z * 3.4); nx /= l; ny /= l; nz /= l; a0 *= q; a1 *= q; a2 *= q; }
        else if (t < 500) { const q = 0.82 + 0.3 * noise(x * 0.9, y * 0.9, z * 0.9); a0 *= q; a1 *= q; a2 *= q; }
        const up = 0.55 + 0.45 * ny, low = 0.5 + 0.5 * smooth(0, 24, y), st = lamps(x, Math.min(y, 6.5), z) * Math.exp(-Math.max(0, y - 5) / 6) * (leaf ? 0.8 : 0.4) + 0.006 + 0.03 * Math.exp(-y / 14);
        if (night) { const near = kind === SLAB ? prim[p + 13] : 0; r = a0 * (0.012 * up * low + st + near); g = a1 * (0.014 * up * low + st * 0.72 + near * 0.72); b = a2 * (0.026 * up * low + st * 0.44 + near * 0.45); }
        else { const c = nx * SUN[0] + ny * SUN[1] + nz * SUN[2], s = c > 0 && !cast(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, SUN[0], SUN[1], SUN[2], 400, true, true) ? c : 0; r = a0 * (0.42 * up * low + 1.5 * s); g = a1 * (0.5 * up * low + 1.36 * s); b = a2 * (0.62 * up * low + 1.12 * s); }
      }
    } else {
      // Ground: roads with markings and kerbs, pavements, and planted plots.
      const ix = near(xs, x), iz = near(zs, z), ax = Math.abs(x - xs[ix]), az = Math.abs(z - zs[iz]), wx = xs[ix + 1], wz = zs[iz + 1], road = ax < wx - 3 || az < wz - 3, walk = !road && (ax < wx || az < wz), park = z > BOULEVARD + WIDE && z < 176 && x > -130 && x < 96;
      let a = 0.07, gloss = 0, col = [1, 1, 1], pool = 0;
      if (road) {
        const q = noise(x * 0.35, 1, z * 0.35), cross = ax < wx - 3 && az < wz - 3, [across, along, ww] = az < wz - 3 && !(ax < wx - 3) ? [z - zs[iz], x, wz] : [x - xs[ix], z, wx];
        a = 0.045 + 0.02 * q; gloss = 0.25 + 0.75 * smooth(0.35, 0.65, fbm(x * 0.12, 4, z * 0.12, 3));
        if (!cross && t < 500) { const lane = (ww - 3) / (ww > 10 ? 3 : 1), m = Math.abs(((Math.abs(across) + lane / 2) % lane) - lane / 2); if (ww > 10 && Math.abs(across) < 0.7) { a = 0.16; col = [0.55, 0.8, 0.35]; gloss = 0; } else if (Math.abs(across) > 1 && m < 0.08 && ((along % 9) + 9) % 9 < 4) a = 0.42; else if (ww - 3 - Math.abs(across) < 0.35) a = 0.3; }
        if (cross === false && t < 400) { const other = az < wz - 3 && !(ax < wx - 3) ? ax - wx : az - wz; if (other < 3.2 && other > -0.2 && (((across % 1.1) + 1.1) % 1.1) < 0.55) a = 0.42; }
      } else if (walk) { a = 0.2 + 0.05 * noise(x * 1.2, 2, z * 1.2); if (t < 200 && (((x % 0.6) + 0.6) % 0.6 < 0.03 || ((z % 0.6) + 0.6) % 0.6 < 0.03)) a *= 0.75; gloss = 0.25; }
      else if (park) { const path = Math.abs(Math.sin(x * 0.045 + Math.sin(z * 0.05) * 1.4) * 14 - (z - 112) * 0.35) < 2.2; a = path ? 0.24 : 0.12 + 0.07 * noise(x * 1.4, 2, z * 1.4); if (!path) col = [0.55, 0.9, 0.35]; else gloss = 0.2; }
      else { a = 0.13 + 0.06 * noise(x * 0.3, 6, z * 0.3); if (x > -44 && x < 44 && z > -48 && z < 27) {
        const path = Math.abs(Math.hypot(x * 0.62, z + 4) - 19) < 1.7 || (Math.abs(x) < 17 && Math.abs(z) < 13) || Math.abs(x - 19) < 1.6;
        pool = x > -15 && x < 13 && z > -37 && z < -27.5 ? 2 : x > -18 && x < 16 && z > -40 && z < -24.5 ? 1 : 0;
        if (path || pool) { a = 0.24 + 0.05 * noise(x * 1.5, 3, z * 1.5); gloss = 0.25; if (((x % 1.2) + 1.2) % 1.2 < 0.03 || ((z % 1.2) + 1.2) % 1.2 < 0.03) a *= 0.7; } else { a = 0.1 + 0.07 * noise(x * 1.8, 2, z * 1.8); col = [0.55, 0.95, 0.35]; }
      } }
      if (night) {
        const lob = 0.55 * Math.exp(-(Math.max(0, Math.abs(x) - 14) ** 2 + Math.max(0, Math.abs(z) - 9) ** 2) / 160), shop = road || walk ? 0.05 : 0.015, e = lamps(x, 0, z) + shop + lob * 0.8, pk = park ? 0.05 : 0;
        r = a * col[0] * (e + pk + 0.012); g = a * col[1] * ((e + pk) * 0.72 + 0.014); b = a * col[2] * ((e + pk) * 0.44 + 0.024);
      } else { const s = !cast(x, 0.02, z, SUN[0], SUN[1], SUN[2], 500, true, true) ? SUN[1] : 0; r = a * col[0] * (0.36 + 1.5 * s); g = a * col[1] * (0.43 + 1.36 * s); b = a * col[2] * (0.54 + 1.12 * s); }
      if (pool === 2) { const q = 1 - Math.abs(noise(x * 1.1 + noise(x, 3, z) * 2, 1, z * 1.1) - 0.5) * 2, k = (night ? 0.5 : 0.75) * (0.7 + 0.6 * q ** 5); r = 0.05 * k; g = 0.62 * k; b = 0.72 * k; gloss = 1; }
      if (gloss && !depth && t < 900) {
        const k = gloss * (0.05 + 0.95 * (1 - Math.min(1, -dy)) ** 5) * (night ? 0.95 : 0.35), rough = 0.05;
        if (k > 0.004) { const nx = (rnd() - 0.5) * rough * 0.35, nz = (rnd() - 0.5) * rough * 0.35, up = dx * nx + dy + dz * nz; let ex = dx - 2 * up * nx, ey = Math.abs(dy - 2 * up) * (0.7 + 0.8 * rnd()) + 0.002, ez = dz - 2 * up * nz; const l = Math.hypot(ex, ey, ez), q = [0, 0, 0]; radiance(x, 0.02, z, ex / l, ey / l, ez / l, q, 1); r += Math.min(q[0], 3) * k; g += Math.min(q[1], 3) * k; b += Math.min(q[2], 3) * k; }
      }
    }
    // Haze takes the colour of the sky behind it.
    const T = Math.exp(-t / (night ? 2100 : 2600)); sky(dx, Math.max(0.012, dy * 0.4), dz, sk);
    o[0] = r * T + sk[0] * (1 - T); o[1] = g * T + sk[1] * (1 - T); o[2] = b * T + sk[2] * (1 - T);
  }

  const c = [0, 0, 0];
  for (view of views) for (let y = worker; y < view.h; y += of) {
    const G = Math.round(Math.sqrt(view.spp)), out = new Float32Array(view.w * 3), mask = new Uint8Array(view.w), far = new Float32Array(view.w);
    for (let x = 0; x < view.w; x++) {
      front = 0; let close = 9000;
      for (let s = 0; s < G * G; s++) {
        const fx = (x + ((s % G) + rnd()) / G) / view.w, fy = (y + (Math.floor(s / G) + rnd()) / G) / view.h;
        let dx, dy, dz;
        if (view.pano) { const az = fx * 2 * Math.PI, el = view.top + (view.bottom - view.top) * fy; dx = Math.sin(az) * Math.cos(el); dy = Math.sin(el); dz = Math.cos(az) * Math.cos(el); }
        else { const a = view.x0 + (view.x1 - view.x0) * fx, h = view.y1 + (view.y0 - view.y1) * fy - view.eye[1]; dx = view.f[0] * view.d + view.r[0] * a; dy = h; dz = view.f[1] * view.d + view.r[1] * a; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l; }
        first = 9000;
        radiance(view.eye[0], view.eye[1], view.eye[2], dx || 1e-9, dy || 1e-9, dz || 1e-9, c, 0);
        close = Math.min(close, first);
        for (let k = 0; k < 3; k++) out[x * 3 + k] += Math.min(c[k], 3.2);
      }
      for (let k = 0; k < 3; k++) out[x * 3 + k] /= G * G;
      mask[x] = (255 * front) / (G * G); far[x] = close;
    }
    parentPort.postMessage({ frame: view.frame, y, out, mask, far }, [out.buffer, far.buffer]);
  }
  process.exit(0);
}

/* ---------- the city ---------- */
const P = [], BL = [];
let seed = 4211;
const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const put = (kind, cx, cz, hx, hz, y0, y1, o = {}) => { const a = o.turn ?? 0, c = o.rgb ?? [0.5, 0.5, 0.5]; P.push(kind, cx, cz, Math.cos(a), Math.sin(a), hx, hz, y0, y1, o.b ?? 0, ...c, o.x ?? 0); };
const xs = [], zs = [];
{ // Street centre lines and half widths. The avenue and the boulevard meet beside the tower.
  const lay = (out, at, gap) => { out.push(at, WIDE); for (const s of [-1, 1]) { let p = at, k = 0; while (Math.abs(p) < 3600) { p += s * (gap + (hash(k, out.length, s) - 0.5) * 26 + (k ? 0 : 6)); out.push(p, ++k % 4 === 0 ? WIDE : NARROW); } } };
  lay(xs, AVENUE, 96); lay(zs, BOULEVARD, 88);
}
const WALLS = [[0.62, 0.55, 0.45], [0.7, 0.66, 0.58], [0.55, 0.42, 0.33], [0.6, 0.58, 0.55], [0.72, 0.62, 0.5], [0.5, 0.5, 0.5], [0.66, 0.5, 0.42], [0.74, 0.72, 0.68]];
const tree = (x, z, h, r) => { put(TREE, x, z, r, r, h * 0.32, h, { rgb: pick([[0.1, 0.17, 0.05], [0.13, 0.2, 0.06], [0.08, 0.14, 0.06]]) }); put(PLAIN, x, z, 0.14, 0.14, 0, h * 0.5, { rgb: [0.16, 0.12, 0.09] }); };
function building(x, z, hx, hz, h, turn, dist, shops) {
  const style = h > 34 && rnd() < 0.42 ? 1 : rnd() < 0.55 ? 0 : 2, fh = style === 1 ? 3.7 : 3.05 + rnd() * 0.25, bw = style === 1 ? 1.7 : 2.7 + rnd() * 1.3, col = pick(WALLS), b = BL.length / B;
  const floors = Math.max(1, Math.round((h - 4.2) / fh)); h = 4.2 + floors * fh;
  BL.push(rnd(), style, fh, bw, style === 1 ? 0.93 : style === 2 ? 0.42 + rnd() * 0.15 : 0.55 + rnd() * 0.2, ...col, style === 1 ? 0.12 + rnd() * 0.3 : 0.3 + rnd() * 0.3, x, z, shops ? 1 : 0);
  const at = (a, c) => [x + a * Math.cos(turn) + c * Math.sin(turn), z - a * Math.sin(turn) + c * Math.cos(turn)], o = { turn, b };
  const step = h > 42 && rnd() < 0.5;
  put(WALL, x, z, hx, hz, 0, step ? 4.2 + Math.floor(floors * 0.72) * fh : h, o); if (step) put(WALL, x, z, hx * 0.74, hz * 0.74, 0, h, o);
  const [tx, tz] = step ? [hx * 0.74, hz * 0.74] : [hx, hz];
  // Parapet, lift room and the water tanks on every roof.
  if (dist < 900) for (const [a, c, p, q] of [[0, tz - 0.12, tx, 0.12], [0, -tz + 0.12, tx, 0.12], [tx - 0.12, 0, 0.12, tz], [-tx + 0.12, 0, 0.12, tz]]) { const [u, v] = at(a, c); put(PLAIN, u, v, p, q, h, h + 1.05, { turn, rgb: col }); }
  { const [u, v] = at((rnd() - 0.5) * tx, (rnd() - 0.5) * tz * 0.8); put(PLAIN, u, v, Math.min(2.6, tx * 0.4), Math.min(2, tz * 0.4), h, h + 2.9, { turn, rgb: col.map((q) => q * 0.9) }); }
  if (dist < 900) for (let k = 0, n = 1 + Math.floor(rnd() * 4); k < n; k++) { const [u, v] = at((rnd() - 0.5) * tx * 1.6, (rnd() - 0.5) * tz * 1.6), r = 0.55 + rnd() * 0.35; put(PLAIN, u, v, r, r, h, h + 1.5 + rnd(), { turn: rnd(), rgb: rnd() < 0.6 ? [0.05, 0.05, 0.055] : [0.6, 0.6, 0.58] }); }
  if (h > 55) { put(LAMP, x, z, 0.35, 0.35, h + 3, h + 3.7, { rgb: [3, 0.12, 0.08] }); put(PLAIN, x, z, 0.08, 0.08, h, h + 3, {}); }
  if (h > 30 && rnd() < 0.2) { const c = pick([[1.6, 0.9, 0.4], [0.5, 0.9, 1.7], [1.6, 0.35, 0.5]]); for (const s of [-1, 1]) { const [u, v] = at(0, s * (tz + 0.06)); put(LAMP, u, v, tx, 0.05, h - 0.35, h - 0.1, { turn, rgb: c, x: 5 }); const [u2, v2] = at(s * (tx + 0.06), 0); put(LAMP, u2, v2, 0.05, tz, h - 0.35, h - 0.1, { turn, rgb: c, x: 5 }); } }
  // Balconies and window units, close enough to be seen.
  if (style !== 1 && dist < 420 && !step) for (let f = 1; f <= floors; f++) for (const [ax, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
    const W = ax ? hz : hx, D = ax ? hx : hz, y = 4.2 + (f - 1) * fh; if (hash(b, ax, s) < 0.35) continue;
    for (const e of W > 7 ? [-0.52, 0.52] : [0]) { const c = e * W, w = Math.min(2.4, W * 0.42), glow = 0.02 + 0.13 * (hash(b * 7 + f, ax * 2 + s, e * 9) < 0.45 ? 1 : 0); const [u, v] = ax ? at(s * (D + 0.6), c) : at(c, s * (D + 0.6)), [p, q] = ax ? [0.6, w] : [w, 0.6]; put(SLAB, u, v, p, q, y - 0.12, y + 0.05, { turn, rgb: col, x: glow }); const [u2, v2] = ax ? at(s * (D + 1.15), c) : at(c, s * (D + 1.15)); put(SLAB, u2, v2, ax ? 0.05 : w, ax ? w : 0.05, y, y + 0.95, { turn, rgb: rnd() < 0.5 ? col : [0.2, 0.2, 0.2], x: glow * 0.3 }); }
    if (hash(b + f, ax, s * 5) < 0.5) { const [u, v] = ax ? at(s * (D + 0.22), W * 0.05) : at(W * 0.05, s * (D + 0.22)); put(SLAB, u, v, ax ? 0.2 : 0.42, ax ? 0.42 : 0.2, y + 0.3, y + 0.9, { turn, rgb: [0.62, 0.62, 0.6] }); }
  }
}
const sortPairs = (a) => { const q = []; for (let i = 0; i < a.length; i += 2) q.push([a[i], a[i + 1]]); return q.sort((p, r) => p[0] - r[0]); };
const X = sortPairs(xs), Z = sortPairs(zs);
/** Height of the skyline: three clusters of towers above a mid-rise city. */
const rise = (x, z) => 0.9 * Math.exp(-((x + 300) ** 2 + (z + 620) ** 2) / 90000) + Math.exp(-((x - 420) ** 2 + (z + 420) ** 2) / 70000) + 0.9 * Math.exp(-((x + 160) ** 2 + (z - 760) ** 2) / 90000) + 0.8 * Math.exp(-((x + 1100) ** 2 + (z - 100) ** 2) / 200000) + 0.7 * Math.exp(-((x - 1200) ** 2 + (z - 500) ** 2) / 250000);
for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Z.length - 1; j++) {
  const x0 = X[i][0] + X[i][1] + 1.5, x1 = X[i + 1][0] - X[i + 1][1] - 1.5, z0 = Z[j][0] + Z[j][1] + 1.5, z1 = Z[j + 1][0] - Z[j + 1][1] - 1.5, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, dist = Math.hypot(cx, cz);
  if (dist > 3300) continue;
  if (x0 < 0 && x1 > 0 && z0 < 0 && z1 > 0) {
    for (let k = 0; k < 90; k++) { const x = -42 + rnd() * 84, z = -47 + rnd() * 70; if (Math.abs(x) < 22 && z > -42) continue; tree(x, z, 4 + rnd() * 4, 1.8 + rnd() * 1.6); }
    for (let k = 0; k < 11; k++) { tree(-19 + k * 3.6, -43, 6 + rnd() * 2, 1.9); if (k % 2) for (const z of [-26, -39]) put(PLAIN, -17 + k * 3, z, 0.9, 0.35, 0.25, 0.4, { rgb: [0.8, 0.78, 0.74] }); }
    for (let k = 0; k < 40; k++) { const a = (k / 40) * 6.283; put(LAMP, Math.cos(a) * 28, Math.sin(a) * 16.6 - 4, 0.09, 0.09, 0.55, 0.75, { rgb: [2.8, 2, 1.15] }); }
    continue;
  }
  if (z0 > BOULEVARD && z0 < 150 && x1 > -120 && x0 < 80) { // the park
    for (let k = 0; k < 46; k++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); tree(x, z, 5 + rnd() * 4.5, 2.4 + rnd() * 2.2); }
    for (let k = 0; k < 9; k++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); put(LAMP, x, z, 0.16, 0.16, 3.2, 3.55, { rgb: [2.6, 1.9, 1.1] }); put(PLAIN, x, z, 0.05, 0.05, 0, 3.2, {}); }
    continue;
  }
  const nx = Math.max(1, Math.round((x1 - x0) / (dist > 1500 ? 34 : 23))), nz = Math.max(1, Math.round((z1 - z0) / (dist > 1500 ? 34 : 24)));
  for (let a = 0; a < nx; a++) for (let c = 0; c < nz; c++) {
    if (nx > 2 && nz > 2 && a > 0 && a < nx - 1 && c > 0 && c < nz - 1 && rnd() < 0.6) { if (dist < 700) tree(x0 + ((a + 0.5) / nx) * (x1 - x0), z0 + ((c + 0.5) / nz) * (z1 - z0), 6 + rnd() * 4, 3); continue; }
    if (rnd() < 0.05) continue;
    const w = (x1 - x0) / nx, d = (z1 - z0) / nz, x = x0 + w * (a + 0.5), z = z0 + d * (c + 0.5), k = rise(x, z);
    let h = 9 + rnd() * 13 + (rnd() < 0.22 ? 12 : 0); if (rnd() < Math.min(0.6, k * 0.75)) h = 34 + rnd() ** 1.4 * 104 * Math.min(1, k + 0.3);
    // Keep the tower's immediate neighbours modest.
    if (dist < 230) h = Math.min(h, 13 + rnd() * 15);
    if (x < -60 && z > -10 && dist < 260) h = Math.min(h, 10 + rnd() * 5);
    building(x, z, w / 2 - 1 - rnd() * 1.6, d / 2 - 1 - rnd() * 1.6, h, dist > 520 ? (hash(i, j, 5) - 0.5) * 0.3 : 0, dist, dist < 1200 && (a === 0 || a === nx - 1 || c === 0 || c === nz - 1) && rnd() < 0.8);
  }
}
/* Street furniture: lamps, trees, and the trails that traffic leaves in a long exposure. */
for (const [list, isX] of [[X, true], [Z, false]]) for (const [p, w] of list) {
  if (Math.abs(p) > 2600) continue;
  const far = Math.abs(p) < 420 ? 640 : 1500, g = 26;
  for (let s = -Math.floor(far / g); s * g <= far; s++) for (const side of [-1, 1]) {
    const q = s * g, o = p + side * (w - 1.6), [x, z] = isX ? [o, q] : [q, o], d = Math.hypot(x, z), r = d < 500 ? 0.16 : 0.4;
    const inner = isX ? [o - side * 1.4, q] : [q, o - side * 1.4];
    put(LAMP, inner[0], inner[1], isX ? r * 2.4 : r, isX ? r : r * 2.4, 7.55, 7.68 + (d > 500 ? 0.3 : 0), { rgb: [5.2, 3.7, 2.1] });
    if (d < 420) { put(PLAIN, x, z, 0.07, 0.07, 0, 7.7, { rgb: [0.25, 0.25, 0.25] }); put(PLAIN, (x + inner[0]) / 2, (z + inner[1]) / 2, isX ? 0.7 : 0.04, isX ? 0.04 : 0.7, 7.66, 7.74, { rgb: [0.25, 0.25, 0.25] }); }
    if (d < 520 && rnd() < 0.62) { const t = q + 13 + (rnd() - 0.5) * 6; tree(isX ? o : t, isX ? t : o, 5 + rnd() * 2.5, 2 + rnd() * 1.1); }
  }
  // Red going one way, white the other. Traffic keeps left.
  if (process.argv[3] === "day") continue;
  const lanes = w > 10 ? [2.6, 5.8] : [2]; for (const l of lanes) for (const side of [-1, 1]) {
    let q = -far; while (q < far) { const len = 14 + rnd() * (w > 10 ? 70 : 30), gap = (w > 10 ? 22 : 60) + rnd() * (w > 10 ? 90 : 170), o = p + side * l + (rnd() - 0.5) * 0.5, white = isX ? side > 0 : side < 0; for (const e of [-0.62, 0.62]) { const m = q + len / 2, [x, z] = isX ? [o + e, m] : [m, o + e], th = 0.045, k = 0.5 + rnd() * 0.7; put(LAMP, x, z, isX ? th : len / 2, isX ? len / 2 : th, 0.62, 0.71, { rgb: (white ? [2.6, 2.3, 1.9] : [2.4, 0.16, 0.07]).map((v) => v * k), x: 5 }); } q += len + gap; }
  }
}
// Cars: parked along the kerbs, and on the move by day.
const time0 = process.argv[3] ?? "night";
for (const [list, isX] of [[X, true], [Z, false]]) for (const [p, w] of list) {
  if (Math.abs(p) > 430) continue;
  const car = (o, q) => { const [x, z] = isX ? [o, q] : [q, o], c = pick([[0.75, 0.75, 0.75], [0.7, 0.7, 0.7], [0.08, 0.08, 0.09], [0.35, 0.05, 0.04], [0.1, 0.16, 0.3], [0.4, 0.4, 0.42], [0.72, 0.6, 0.1]]), b = (l, h, y0, y1, rgb) => put(PLAIN, x, z, isX ? h : l, isX ? l : h, y0, y1, { rgb }); b(2.05, 0.85, 0.28, 0.86, c); b(1.15, 0.74, 0.86, 1.38, [0.05, 0.06, 0.07]); b(1, 0.72, 1.38, 1.44, c); };
  const cross = isX ? Z : X, clear = (q) => cross.every(([c, v]) => Math.abs(q - c) > v + 4);
  for (let q = -430; q < 430; q += 6.4) for (const side of [-1, 1]) {
    if (rnd() < 0.34 && clear(q)) car(p + side * (w - 4.1), q);
    if (time0 === "day" && w > 10 && rnd() < 0.3) car(p + side * (rnd() < 0.5 ? 2.6 : 5.6), q + rnd() * 3);
    if (time0 === "day" && w < 10 && rnd() < 0.05) car(p + side * 1.6, q);
  }
}
// Stand-in for our tower, seen only in reflections and shadows.
{ const b = BL.length / B; BL.push(0.37, 0, 3.3, 3, 0.8, 0.75, 0.72, 0.66, 0.7, 0, 0, 1); put(WALL, 0, 0, 13, 8.5, 0, 82, { b, x: 9 }); }

function buildNodes() {
  const n = P.length / S, bb = new Float32Array(n * 6), cen = new Float32Array(n * 3), order = Uint32Array.from({ length: n }, (_, i) => i), out = [];
  for (let i = 0; i < n; i++) { const p = i * S, c = Math.abs(P[p + 3]), s = Math.abs(P[p + 4]), ex = P[p + 5] * c + P[p + 6] * s, ez = P[p + 5] * s + P[p + 6] * c; bb.set([P[p + 1] - ex, P[p + 7], P[p + 2] - ez, P[p + 1] + ex, P[p + 8], P[p + 2] + ez].map((v, k) => v + (k < 3 ? -1e-3 : 1e-3)), i * 6); for (let k = 0; k < 3; k++) cen[i * 3 + k] = (bb[i * 6 + k] + bb[i * 6 + 3 + k]) / 2; }
  const rec = (s, e) => {
    const me = out.length / 8, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], c = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = s; i < e; i++) for (let k = 0; k < 3; k++) { const o = order[i]; b[k] = Math.min(b[k], bb[o * 6 + k]); b[k + 3] = Math.max(b[k + 3], bb[o * 6 + 3 + k]); c[k] = Math.min(c[k], cen[o * 3 + k]); c[k + 3] = Math.max(c[k + 3], cen[o * 3 + k]); }
    out.push(...b, s, e - s); if (e - s <= 3) return;
    const d = [0, 1, 2].map((k) => c[k + 3] - c[k]), ax = d.indexOf(Math.max(...d)), sub = order.subarray(s, e); sub.sort((p, q) => cen[p * 3 + ax] - cen[q * 3 + ax]);
    const m = (s + e) >> 1; rec(s, m); out[me * 8 + 6] = out.length / 8; out[me * 8 + 7] = 0; rec(m, e);
  };
  rec(0, n); return { nodes: new Float64Array(out), order };
}

const [, , which = "hero", time = "night", width = "1600", spp = "4", list] = process.argv, night = time === "night", t0 = Date.now();
const tree0 = buildNodes(), share = (a) => { const b = new a.constructor(new SharedArrayBuffer(a.byteLength)); b.set(a); return b; };
const w = +width, framed = { w, h: 2 * Math.round((w * (VIEW.y1 - VIEW.y0)) / (VIEW.x1 - VIEW.x0) / 2), spp: +spp }, views = [];
if (which === "hero") views.push({ ...VIEW, ...framed });
else if (which === "drone") for (const k of list ? list.split(",").map(Number) : Array.from({ length: KEYS }, (_, i) => i)) { if (list || !existsSync(`.work/drone/city-${k}.png`)) views.push({ ...droneView(k / KEYS), ...framed, drone: true, frame: k }); }
else { const top = (38 * Math.PI) / 180, bottom = (-58 * Math.PI) / 180; views.push({ pano: true, eye: [0.01, which === "low" ? 19 : 58, 0.01], top, bottom, w, h: Math.round((w * (top - bottom)) / (2 * Math.PI)), spp: +spp }); }
if (!views.length) process.exit(0);
const h = views[0].h, T = +(process.env.THREADS ?? 4), open = new Map();
console.log(which, time, P.length / S, "parts", BL.length / B, "buildings", `${w}x${h}`);
await mkdir(which === "drone" ? ".work/drone" : ".work/city", { recursive: true });
const data = { prim: share(Float32Array.from(P)), bld: share(Float32Array.from(BL)), nodes: share(tree0.nodes), order: share(tree0.order), xs, zs, night, views, of: T };
const saves = [];
await Promise.all(Array.from({ length: T }, (_, n) => new Promise((ok, no) => {
  const k = new Worker(new URL(import.meta.url), { workerData: { ...data, n } });
  k.on("message", ({ frame, y, out, mask, far }) => {
    if (!open.has(frame)) open.set(frame, { acc: new Float32Array(w * h * 3), before: Buffer.alloc(w * h), depth: new Float32Array(w * h), left: h });
    const o = open.get(frame); o.acc.set(out, y * w * 3); o.before.set(mask, y * w); o.depth.set(far, y * w);
    if (!--o.left) { open.delete(frame); saves.push(finish(o, frame)); }
  });
  k.on("error", no); k.on("exit", ok);
})));
await Promise.all(saves);

/** Lens glow, then a film-like curve. */
async function finish({ acc, before, depth }, frame) {
  const wrap = !!views[0].pano;
  function blur(src, r) {
    let a = src; for (let pass = 0; pass < 2; pass++) for (const [stride, count, lines, jump, loop] of [[1, w, h, w, wrap], [w, h, w, 1, false]]) {
      const o = new Float32Array(a.length), k = 1 / (2 * r + 1); const ix = (i) => (loop ? ((i % count) + count) % count : Math.min(count - 1, Math.max(0, i)));
      for (let l = 0; l < lines; l++) for (let c = 0; c < 3; c++) { const base = l * jump; let s = 0; for (let i = -r; i <= r; i++) s += a[(base + ix(i) * stride) * 3 + c]; for (let i = 0; i < count; i++) { o[(base + i * stride) * 3 + c] = s * k; s += a[(base + ix(i + r + 1) * stride) * 3 + c] - a[(base + ix(i - r) * stride) * 3 + c]; } }
      a = o;
    } return a;
  }
  if (night) { const hot = acc.map((v) => Math.max(0, v - 0.35)); const g1 = blur(hot, Math.max(1, Math.round(w / 1100))), g2 = blur(hot, Math.round(w / 190)); for (let i = 0; i < acc.length; i++) acc[i] += g1[i] * 0.4 + g2[i] * 0.42; }
  const px = Buffer.alloc(w * h * 3), gain = night ? 1.5 : 1;
  for (let i = 0; i < acc.length; i++) { const c = Math.max(0, acc[i] * gain), m = c < 0.55 ? c : 0.55 + 0.45 * (1 - Math.exp(-(c - 0.55) / 0.45)); px[i] = 255 * m ** (1 / 2.2); }
  const name = which === "drone" ? `.work/drone/city-${frame}` : `.work/city/${which}-${time}`;
  if (which === "drone") await writeFile(`${name}.f32`, Buffer.from(depth.buffer));
  if (which !== "low" && which !== "high") await sharp(before, { raw: { width: w, height: h, channels: 1 } }).png().toFile(which === "drone" ? `${name}-front.png` : ".work/city/hero-front.png");
  await sharp(px, { raw: { width: w, height: h, channels: 3 } }).png().toFile(`${name}.png`);
  console.log("done", frame ?? "", ((Date.now() - t0) / 1000).toFixed(0), "s");
}
