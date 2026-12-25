/**
 * Turns the drone key frames into a smooth lap around the tower.
 *
 *   node scripts/make-drone.mjs [first key] [keys]      (THREADS=3)
 *
 * Every key frame knows how far away each pixel is, so the frames in between are made by
 * moving the camera through the two pictures on either side. Needs ffmpeg on the path.
 * Writes public/skyline/drone.mp4 and drone-s.mp4.
 */
import { Worker, isMainThread, workerData, parentPort } from "node:worker_threads";
import { mkdir, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import sharp from "sharp";
import { droneView, KEYS, VIEW } from "./tower-camera.mjs";

const BETWEEN = 5, DIR = ".work/drone", OUT = `${DIR}/frames`;

if (!isMainThread) {
  const cache = new Map();
  /** Tower over city, minus whatever stands in front, with the lens glow of its lit rooms. */
  async function key(k) {
    k %= KEYS;
    if (cache.has(k)) return cache.get(k);
    const read = async (p, ch) => { const { data, info } = await sharp(p).toColourspace("srgb").raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height, ch: info.channels ?? ch }; };
    const [city, front, tower] = await Promise.all([read(`${DIR}/city-${k}.png`), read(`${DIR}/city-${k}-front.png`), read(`${DIR}/tower-${k}.png`)]);
    const floats = async (p) => { const b = await readFile(p); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
    const [depth, near] = await Promise.all([floats(`${DIR}/city-${k}.f32`), floats(`${DIR}/tower-${k}.f32`)]);
    const { w, h } = city, rgb = Buffer.from(city.data), glow = Buffer.alloc(w * h * 3), left = Math.round((-30 - VIEW.x0) * (w / (VIEW.x1 - VIEW.x0)));
    for (let y = 0; y < h; y++) for (let x = 0; x < tower.w; x++) {
      const t = (y * tower.w + x) * 4, i = y * w + x + left, a = (tower.data[t + 3] / 255) * (1 - front.data[i * front.ch] / 255);
      if (!a) continue;
      for (let c = 0; c < 3; c++) { rgb[i * 3 + c] = rgb[i * 3 + c] * (1 - a) + tower.data[t + c] * a; glow[i * 3 + c] = Math.max(0, tower.data[t + c] - 120) * 1.7 * a; }
      if (a > 0.5) depth[i] = near[y * tower.w + x];
    }
    const per = w / (VIEW.x1 - VIEW.x0), raw = { width: w, height: h, channels: 3 };
    for (const [sigma, strength] of [[0.35, 0.22], [2.4, 0.34]]) {
      const soft = await sharp(glow, { raw }).blur(Math.max(0.4, sigma * per)).raw().toBuffer();
      for (let i = 0; i < rgb.length; i++) rgb[i] = 255 - ((255 - rgb[i]) * (255 - soft[i] * strength)) / 255;
    }
    // Pixels beside a nearer object carry some of its colour; they are not to be trusted for what lies behind.
    const mixed = new Uint8Array(w * h);
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x, d = depth[i] * 0.88; for (let q = -2; q <= 2 && !mixed[i]; q++) for (let p = -2; p <= 2; p++) if (depth[i + q * w + p] < d) { mixed[i] = 1; break; } }
    // Repaint them from the clean background around them.
    const todo = Uint8Array.from(mixed);
    for (let pass = 0; pass < 5; pass++) {
      const now = Uint8Array.from(todo);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x; if (!now[i]) continue; let n = 0, a = 0, b = 0, c = 0;
        for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const j = i + q * w + p; if (now[j] || depth[j] < depth[i] * 0.88) continue; n++; a += rgb[j * 3]; b += rgb[j * 3 + 1]; c += rgb[j * 3 + 2]; }
        if (n) { rgb[i * 3] = a / n; rgb[i * 3 + 1] = b / n; rgb[i * 3 + 2] = c / n; todo[i] = 0; }
      }
    }
    const out = { rgb, depth, mixed, w, h, view: droneView(k / KEYS) };
    cache.set(k, out); if (cache.size > 2) cache.delete(cache.keys().next().value);
    return out;
  }
  const D = VIEW.d;
  const cubic = (t) => [((-0.5 * t + 1) * t - 0.5) * t, (1.5 * t - 2.5) * t * t + 1, ((-1.5 * t + 2) * t + 0.5) * t, (0.5 * t - 0.5) * t * t];

  function between(A, B, t, view) {
    const { w, h } = A, px = (VIEW.x1 - VIEW.x0) / w, py = (VIEW.y1 - VIEW.y0) / h, z = new Float32Array(w * h).fill(1e9);
    // Distances first: carry both depth maps to the new viewpoint, keeping the nearest.
    for (const S of [A, B]) {
      const e = S.view.eye, f = S.view.f, r = S.view.r, dx = e[0] - view.eye[0], dy = e[1] - view.eye[1], dz = e[2] - view.eye[2];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const a = VIEW.x0 + (x + 0.5) * px, b = VIEW.y1 - (y + 0.5) * py - e[1], X = f[0] * D + r[0] * a, Z = f[1] * D + r[1] * a, k = S.depth[y * w + x] / Math.sqrt(X * X + b * b + Z * Z);
        const wx = X * k + dx, wy = b * k + dy, wz = Z * k + dz, d = wx * view.f[0] + wz * view.f[1]; if (d < 1) continue;
        const u = ((wx * view.r[0] + wz * view.r[1]) * D / d - VIEW.x0) / px - 0.5, v = (VIEW.y1 - view.eye[1] - (wy * D) / d) / py - 0.5, x0 = Math.floor(u), y0 = Math.floor(v);
        for (let q = 0; q < 2; q++) for (let p = 0; p < 2; p++) { const I = x0 + p, J = y0 + q; if (I >= 0 && J >= 0 && I < w && J < h && d < z[J * w + I]) z[J * w + I] = d; }
      }
    }
    // Gaps belong to whatever lies behind.
    for (let pass = 0; pass < 24; pass++) {
      let gaps = 0; const from = z.slice();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (from[i] < 1e8) continue; let m = -1; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && from[j] < 1e8 && from[j] > m) m = from[j]; if (m > 0) z[i] = m; else gaps++; }
      if (!gaps) break;
    }
    const out = Buffer.alloc(w * h * 3), col = [0, 0, 0];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = VIEW.x0 + (x + 0.5) * px, b = VIEW.y1 - (y + 0.5) * py - view.eye[1], k = Math.min(9000, z[y * w + x]) / D;
      const X = view.eye[0] + (view.f[0] * D + view.r[0] * a) * k, Y = view.eye[1] + b * k, Z = view.eye[2] + (view.f[1] * D + view.r[1] * a) * k;
      let sum = 0, R = 0, G = 0, Bl = 0;
      for (const [S, share] of [[A, 1 - t], [B, t]]) {
        const e = S.view.eye, wx = X - e[0], wy = Y - e[1], wz = Z - e[2], d = wx * S.view.f[0] + wz * S.view.f[1]; if (d < 1) continue;
        const u = ((wx * S.view.r[0] + wz * S.view.r[1]) * D / d - VIEW.x0) / px - 0.5, v = (VIEW.y1 - e[1] - (wy * D) / d) / py - 0.5;
        const inside = u > -0.5 && v > -0.5 && u < w - 0.5 && v < h - 0.5, x0 = Math.floor(u), y0 = Math.floor(v), dist = Math.hypot(wx, wy, wz);
        // Trust a picture only where it saw the same surface.
        let miss = 1e9, own = 0; for (let q = 0; q < 2; q++) for (let p = 0; p < 2; p++) { const I = Math.min(w - 1, Math.max(0, x0 + p)), J = Math.min(h - 1, Math.max(0, y0 + q)), m = Math.abs(S.depth[J * w + I] - dist) / dist; if (m < miss) { miss = m; own = J * w + I; } }
        const g = (S.mixed[own] ? 0.02 : 1) * (share + 0.02) * (inside ? 1 : 1e-4) * (1 / (1 + (miss / 0.03) ** 4) + 1e-3);
        if (S.mixed[own]) { sum += g; R += S.rgb[own * 3] * g; G += S.rgb[own * 3 + 1] * g; Bl += S.rgb[own * 3 + 2] * g; continue; }
        const cx = cubic(u - x0), cy = cubic(v - y0); col[0] = col[1] = col[2] = 0;
        for (let q = 0; q < 4; q++) { const J = Math.min(h - 1, Math.max(0, y0 + q - 1)); for (let p = 0; p < 4; p++) { const I = Math.min(w - 1, Math.max(0, x0 + p - 1)), c = cx[p] * cy[q], o = (J * w + I) * 3; col[0] += S.rgb[o] * c; col[1] += S.rgb[o + 1] * c; col[2] += S.rgb[o + 2] * c; } }
        sum += g; R += col[0] * g; G += col[1] * g; Bl += col[2] * g;
      }
      const o = (y * w + x) * 3, put = (v) => Math.max(0, Math.min(255, v / (sum || 1))); out[o] = put(R); out[o + 1] = put(G); out[o + 2] = put(Bl);
    }
    return out;
  }
  for (const k of workerData.keys) {
    const A = await key(k), B = await key(k + 1);
    for (let s = 0; s < BETWEEN; s++) {
      // Never exactly on a key frame, so every frame is equally sharp.
      const t = (s + 0.5) / BETWEEN, rgb = between(A, B, t, droneView((k + t) / KEYS));
      await sharp(rgb, { raw: { width: A.w, height: A.h, channels: 3 } }).jpeg({ quality: 95, chromaSubsampling: "4:4:4" }).toFile(`${OUT}/${String(k * BETWEEN + s).padStart(4, "0")}.jpg`);
    }
    parentPort.postMessage(k);
  }
  process.exit(0);
}

const first = +(process.argv[2] ?? 0), count = +(process.argv[3] ?? KEYS), T = +(process.env.THREADS ?? 3), t0 = Date.now();
await mkdir(OUT, { recursive: true }); await mkdir("public/skyline", { recursive: true });
const all = Array.from({ length: count }, (_, i) => first + i), size = Math.ceil(count / T);
if (process.argv[2] !== "encode") await Promise.all(Array.from({ length: T }, (_, n) => all.slice(n * size, (n + 1) * size)).filter((k) => k.length).map((keys) => new Promise((ok, no) => { const k = new Worker(new URL(import.meta.url), { workerData: { keys } }); k.on("error", no); k.on("exit", ok); })));
console.log("frames in", ((Date.now() - t0) / 1000).toFixed(0), "s");
if (count === KEYS) for (const [name, width, crf] of [["drone", 1600, 28], ["drone-s", 1040, 29]]) {
  // Short groups of pictures, so dragging back and forth stays instant.
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "25", "-i", `${OUT}/%04d.jpg`, "-vf", `scale=${width}:-2:flags=lanczos`, "-c:v", "libx264", "-preset", "slow", "-crf", String(crf), "-g", "10", "-bf", "0", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", "-an", `public/skyline/${name}.mp4`], { stdio: "inherit" });
  if (r.status) process.exit(1);
}
