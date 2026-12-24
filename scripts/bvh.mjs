/** Triangle BVH shared by the light bake and the tower render. */
export function traverse(s, ox, oy, oz, dx, dy, dz, tmax, any) {
  const { nodes, tri } = s;
  const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
  const stack = s.stack || (s.stack = new Int32Array(64));
  let sp = 0, best = tmax, hit = -1;
  stack[sp++] = 0;
  while (sp) {
    let n = stack[--sp] * 8;
    const x1 = (nodes[n] - ox) * ix, x2 = (nodes[n + 3] - ox) * ix;
    const y1 = (nodes[n + 1] - oy) * iy, y2 = (nodes[n + 4] - oy) * iy;
    const z1 = (nodes[n + 2] - oz) * iz, z2 = (nodes[n + 5] - oz) * iz;
    const lo = Math.max(Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2), 0);
    const hi = Math.min(Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2), best);
    if (lo > hi) continue;
    const a = nodes[n + 6], c = nodes[n + 7];
    if (c === 0) { stack[sp++] = a; stack[sp++] = n / 8 + 1; continue; }
    for (let i = a; i < a + c; i++) {
      const t = i * 9;
      const e1x = tri[t + 3], e1y = tri[t + 4], e1z = tri[t + 5], e2x = tri[t + 6], e2y = tri[t + 7], e2z = tri[t + 8];
      const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (det > -1e-12 && det < 1e-12) continue;
      const inv = 1 / det;
      const tx = ox - tri[t], ty = oy - tri[t + 1], tz = oz - tri[t + 2];
      const u = (tx * px + ty * py + tz * pz) * inv;
      if (u < 0 || u > 1) continue;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
      const v = (dx * qx + dy * qy + dz * qz) * inv;
      if (v < 0 || u + v > 1) continue;
      const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (d > 1e-4 && d < best) { if (any) return i; best = d; hit = i; s.u = u; s.v = v; }
    }
  }
  s.t = best;
  return hit;
}

export function buildBvh(pos, idx, order) {
  const n = idx.length / 3;
  const cen = new Float32Array(n * 3), bb = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) {
    const p = pos[idx[i * 3] * 3 + a], q = pos[idx[i * 3 + 1] * 3 + a], r = pos[idx[i * 3 + 2] * 3 + a];
    bb[i * 6 + a] = Math.min(p, q, r) - 1e-5; bb[i * 6 + 3 + a] = Math.max(p, q, r) + 1e-5; cen[i * 3 + a] = (bb[i * 6 + a] + bb[i * 6 + 3 + a]) / 2;
  }
  const out = [];
  const rec = (s, e) => {
    const me = out.length / 8;
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], c = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = s; i < e; i++) { const t = order[i]; for (let a = 0; a < 3; a++) {
      b[a] = Math.min(b[a], bb[t * 6 + a]); b[a + 3] = Math.max(b[a + 3], bb[t * 6 + 3 + a]); c[a] = Math.min(c[a], cen[t * 3 + a]); c[a + 3] = Math.max(c[a + 3], cen[t * 3 + a]); } }
    out.push(...b, s, e - s);
    if (e - s <= 4) return;
    // Binned surface-area split.
    let best = Infinity, ax = -1, cut = 0;
    const K = 12;
    for (let a = 0; a < 3; a++) {
      const w = c[a + 3] - c[a]; if (w < 1e-6) continue;
      const bins = Array.from({ length: K }, () => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9, 0]);
      for (let i = s; i < e; i++) { const t = order[i]; const B = bins[Math.min(K - 1, Math.floor(((cen[t * 3 + a] - c[a]) / w) * K))]; B[6]++; for (let k = 0; k < 3; k++) { B[k] = Math.min(B[k], bb[t * 6 + k]); B[k + 3] = Math.max(B[k + 3], bb[t * 6 + 3 + k]); } }
      const area = (q) => { const x = q[3] - q[0], y = q[4] - q[1], z = q[5] - q[2]; return x * y + y * z + z * x; };
      const sweep = (rev) => { const q = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9, 0], r = []; for (let i = 0; i < K; i++) { const B = bins[rev ? K - 1 - i : i]; q[6] += B[6]; for (let k = 0; k < 3; k++) { q[k] = Math.min(q[k], B[k]); q[k + 3] = Math.max(q[k + 3], B[k + 3]); } r.push(q[6] ? area(q) * q[6] : 0); } return r; };
      const L = sweep(false), R = sweep(true);
      for (let i = 0; i < K - 1; i++) { const cost = L[i] + R[K - 2 - i]; if (cost < best) { best = cost; ax = a; cut = c[a] + (w * (i + 1)) / K; } }
    }
    let m = s;
    if (ax >= 0) for (let i = s; i < e; i++) if (cen[order[i] * 3 + ax] < cut) { const t = order[i]; order[i] = order[m]; order[m++] = t; }
    if (m === s || m === e) m = (s + e) >> 1;
    rec(s, m);
    out[me * 8 + 6] = out.length / 8; out[me * 8 + 7] = 0;
    rec(m, e);
  };
  rec(0, n);
  return new Float64Array(out);
}
