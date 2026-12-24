/** Draws the project's own textures: Makrana marble, block print, rug, artwork, slats. */
import { mkdir } from "node:fs/promises";
import sharp from "sharp";
await mkdir("public/tex", { recursive: true });

// Tileable value noise.
const P = 64, table = Float32Array.from({ length: P * P }, (_, i) => { const s = Math.sin(i * 91.7 + 3.1) * 47453.5; return s - Math.floor(s); });
const noise = (x, y, per) => {
  const xi = Math.floor(x), yi = Math.floor(y), f = (t) => t * t * (3 - 2 * t), u = f(x - xi), v = f(y - yi);
  const g = (a, b) => table[((((b % per) + per) % per) % P) * P + ((((a % per) + per) % per) % P)];
  return (g(xi, yi) * (1 - u) + g(xi + 1, yi) * u) * (1 - v) + (g(xi, yi + 1) * (1 - u) + g(xi + 1, yi + 1) * u) * v;
};
const fbm = (x, y, per, oct = 5) => { let s = 0, a = 0.5; for (let o = 0; o < oct; o++) { s += a * noise(x, y, per); x *= 2; y *= 2; per *= 2; a /= 2; } return s; };

async function marble(name, N, joints) {
  const px = Buffer.alloc(N * N * 3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x / N) * 4, v = (y / N) * 4;
    const wx = fbm(u + 7, v, 4) * 2.2, wy = fbm(u, v + 9, 4) * 2.2;
    const vein = Math.pow(1 - Math.abs(fbm(u + wx, v + wy, 4, 6) - 0.5) * 2, 22);
    const fine = Math.pow(1 - Math.abs(fbm(u * 2 + wy, v * 2 + wx, 8, 5) - 0.5) * 2, 34) * 0.45;
    const cloud = fbm(u + wx * 0.5, v, 4) - 0.5;
    let k = Math.min(1, vein * 0.55 + fine * 0.6);
    let c = [238 + cloud * 26, 236 + cloud * 26, 231 + cloud * 28].map((q, i) => q * (1 - k) + [148, 150, 156][i] * k);
    if (joints) { const j = N / joints, dx = Math.min(x % j, j - (x % j)), dy = Math.min(y % j, j - (y % j)); if (Math.min(dx, dy) < 1) c = c.map((q) => q * 0.8); }
    for (let i = 0; i < 3; i++) px[(y * N + x) * 3 + i] = Math.max(0, Math.min(255, c[i]));
  }
  await sharp(px, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 84 }).toFile(`public/tex/${name}.webp`);
}
const svg = (name, w, h, body, png) => { const s = sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)); return (png ? s.webp({ quality: 90, alphaQuality: 100 }) : s.flatten({ background: "#fff" }).webp({ quality: 86 })).toFile(`public/tex/${name}.webp`); };

/** Soft-edged colour fields on canvas: [x0, y0, x1, y1, r, g, b] over a ground. */
async function painting(name, w, h, ground, fields) {
  const px = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const n = fbm(x / 70, y / 70, 64), fine = fbm(x / 9 + 40, y / 26, 64, 3), wob = (fbm(x / 34, y / 34 + 9, 64) - 0.5) * 34;
    let c = ground.map((v) => v * (0.86 + 0.28 * n));
    for (const [x0, y0, x1, y1, r, g, b] of fields) {
      const d = Math.min(x - x0 * w, x1 * w - x, y - y0 * h, y1 * h - y) + wob;
      const a = Math.min(1, Math.max(0, d / 22 + 0.5)) * (0.86 + 0.14 * fine);
      const k = 0.78 + 0.44 * (n * 0.6 + fine * 0.4);
      c = c.map((v, i) => v * (1 - a) + [r, g, b][i] * k * a);
    }
    const weave = 1 + (((x >> 1) + (y >> 1)) % 2 ? 0.022 : -0.022);
    for (let i = 0; i < 3; i++) px[(y * w + x) * 3 + i] = Math.max(0, Math.min(255, c[i] * weave));
  }
  await sharp(px, { raw: { width: w, height: h, channels: 3 } }).webp({ quality: 86 }).toFile(`public/tex/${name}.webp`);
}

const buti = (x, y, s, c, c2) => {
  let p = "";
  for (let i = 0; i < 8; i++) p += `<path d="M0 0C${6 * s} ${-9 * s} ${6 * s} ${-20 * s} 0 ${-26 * s}C${-6 * s} ${-20 * s} ${-6 * s} ${-9 * s} 0 0" transform="rotate(${i * 45})" fill="${i % 2 ? c2 : c}"/>`;
  return `<g transform="translate(${x} ${y})">${p}<circle r="${5 * s}" fill="${c}"/></g>`;
};
let print = `<rect width="256" height="256" fill="#1f6b57"/>`;
for (const [x, y] of [[64, 64], [192, 192]]) print += buti(x, y, 1.55, "#f3f1ea", "#e4e6ee");
for (const [x, y] of [[192, 64], [64, 192]]) print += buti(x, y, 0.8, "#cf2e58", "#f3f1ea");


// Upright bronze slats for the lobby screen, transparent between.
let slats = "";
for (let x = 0; x < 128; x += 32) slats += `<rect x="${x + 7}" width="18" height="128" fill="#fff"/>`;

let weave = "";
for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) weave += `<rect x="${x * 8}" y="${y * 8}" width="7.4" height="7.4" rx="2.5" fill="#${(x + y) % 2 ? "e8e8e8" : "a2a2a2"}"/>`;

await Promise.all([
  marble("marble", 1024, 2), marble("marble-slab", 512, 0),
  svg("print", 256, 256, print), 
  painting("art1", 1000, 600, [222, 226, 214], [[0.05, 0.08, 0.95, 0.52, 34, 92, 74], [0.05, 0.57, 0.95, 0.93, 196, 92, 108]]),
  painting("art2", 600, 780, [226, 216, 198], [[0.12, 0.1, 0.6, 0.62, 44, 88, 74], [0.42, 0.45, 0.88, 0.88, 204, 120, 128]]),
  painting("art3", 900, 560, [214, 202, 182], [[0.06, 0.12, 0.44, 0.88, 176, 70, 92], [0.5, 0.12, 0.94, 0.45, 82, 92, 74], [0.5, 0.52, 0.94, 0.88, 206, 158, 92]]),
  svg("slats", 128, 128, slats, true),
  svg("weave", 128, 128, `<rect width="128" height="128" fill="#555"/>${weave}`),
  svg("tile", 256, 256, `<rect width="256" height="256" fill="#c3c6c6"/>${[0, 1, 2, 3].map((r) => [0, 1].map((c) => `<rect x="${c * 128 + 1.5}" y="${r * 64 + 1.5}" width="125" height="61" rx="2" fill="#${["eef0ee", "e8ebe9", "f1f2f0"][(r * 2 + c) % 3]}"/>`).join("")).join("")}`),
]);
