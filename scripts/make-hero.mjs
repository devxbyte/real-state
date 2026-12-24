/**
 * Builds the hero photograph set from the rendered tower and a lake panorama.
 *
 * The render holds six storeys that repeat every four, so rows are reused to reach
 * 22 floors. Writes public/tower/tower.webp, one sharp tile per floor, the views from
 * the flats, and src/data/hero.json with the position of every storey.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { CAM, H, LOBBY, RISE, project } from "./tower-camera.mjs";

const FLOORS = 22, PPM = 40; // working pixels per metre
const FINAL = 3200;
await mkdir("public/tower", { recursive: true });
const raw = (s) => s.raw().toBuffer({ resolveWithObject: true });

async function layer(name) {
  const m = JSON.parse(await readFile(`.work/tower/${name}.json`, "utf8")), v = CAM.views[name];
  const { data, info } = await raw(sharp(`.work/tower/${name}.png`).resize(Math.round((v.x1 - v.x0) * PPM), Math.round((v.y1 - v.y0) * PPM), { fit: "fill" }));
  if (m.scale < PPM) console.log(`${name}: draft render`);
  return { d: data, w: info.width, h: info.height, ...v };
}
const [up, low] = await Promise.all([layer("storeys"), layer("base")]);

/* Picture frame: a slice of the panorama with the far shore a fifth of the way up. */
const CROP = { left: 5014, top: 755, width: 3000, height: 1623 }, SHORE = (2053 - 755) / 1623, AT = 0.685;
const TOWER_M = FLOORS * RISE + LOBBY + 8;
const HM = TOWER_M / 0.765, OH = Math.round(HM * PPM), OW = Math.round((OH * CROP.width) / CROP.height);
const { data: out } = await raw(sharp(".work/raw/sky/dawn.jpg", { limitInputPixels: false }).extract(CROP).removeAlpha().resize(OW, OH, { fit: "fill", kernel: "cubic" }));
const shoreY = Math.round(SHORE * OH), cx = Math.round(AT * OW);
const foot = -1.3; // screen height of the hedge line that meets the water
const rowOf = (v) => shoreY - (v - foot) * PPM;

const src = (layer, x, v) => { const X = Math.round((x - layer.x0) * PPM), Y = Math.round((layer.y1 - v) * PPM); return X < 0 || Y < 0 || X >= layer.w || Y >= layer.h ? -1 : (Y * layer.w + X) * 4; };
const lift = (FLOORS - 6) * RISE, split = LOBBY + 1.12 * RISE;
/** Colour index for a point on the finished tower, in screen metres. */
function sample(x, v) {
  // The garden sinks to the waterline towards its ends.
  if (v < split) return [low, src(low, x, v + (Math.max(0, Math.abs(x) - 21) / 14) ** 1.6 * 9)];
  let u = v;
  if (v - lift > LOBBY + 4.12 * RISE) u = v - lift;
  else while (u >= LOBBY + 5.12 * RISE) u -= 4 * RISE;
  return [up, src(up, x, u)];
}
const half = Math.round(36 * PPM), topRow = Math.floor(rowOf(TOWER_M + 1)), footRow = shoreY + 5;
const HAZE = [214, 222, 236];
for (let y = Math.max(0, topRow); y < footRow; y++) {
  const v = foot + (shoreY - y) / PPM;
  for (let X = -half; X < half; X++) {
    const ox = cx + X; if (ox < 0 || ox >= OW) continue;
    const [l, i] = sample(X / PPM, v); if (i < 0) continue;
    const a = l.d[i + 3] / 255; if (!a) continue;
    const o = (y * OW + ox) * 3;
    for (let k = 0; k < 3; k++) out[o + k] = out[o + k] * (1 - a) + (l.d[i + k] * 0.965 + HAZE[k] * 0.035) * a;
  }
}
/* Reflection: the finished picture upside down, broken up by ripples and fading towards the near bank. */
{
  const from = Math.max(0, shoreY - (OH - shoreY) - 60), copy = Buffer.from(out.subarray(from * OW * 3, shoreY * OW * 3));
  for (let y = footRow; y < OH; y++) {
    const t = (y - shoreY) / (OH - shoreY), depth = Math.max(0, y - shoreY);
    const fade = 0.62 * Math.max(0, 1 - Math.max(0, t - 0.12) / 0.6);
    if (fade <= 0) break;
    const amp = 3 + 26 * t, wob = Math.sin(depth * 0.33 / (0.4 + t)) + 0.6 * Math.sin(depth * 0.81 / (0.5 + t) + 1.3);
    for (let X = -half; X < half; X++) {
      const ox = cx + X; if (ox < 0 || ox >= OW) continue;
      const sx = X + wob * amp * (0.7 + 0.3 * Math.sin(X * 0.011 + depth * 0.05)), my = shoreY - depth - 1 + wob * amp * 0.6;
      const [l, i] = sample(sx / PPM, foot + (shoreY - my) / PPM); if (i < 0) continue;
      const a = (l.d[i + 3] / 255) * fade; if (!a) continue;
      const Y = Math.round(my) - from, SX = Math.min(OW - 1, Math.max(0, Math.round(cx + sx))); if (Y < 0 || Y * OW * 3 >= copy.length) continue;
      const o = (y * OW + ox) * 3, j = (Y * OW + SX) * 3;
      for (let k = 0; k < 3; k++) out[o + k] = out[o + k] * (1 - a) + copy[j + k] * [0.8, 0.88, 0.9][k] * a;
    }
  }
}
const full = () => sharp(out, { raw: { width: OW, height: OH, channels: 3 }, limitInputPixels: false });
const FH = Math.round((FINAL * OH) / OW);
await full().resize(FINAL, FH).sharpen({ sigma: 0.6 }).webp({ quality: 84 }).toFile("public/tower/tower.webp");

/* Storey lines, measured at the middle of the front edge. */
const line = (f) => { const p = project([-3, LOBBY + (f - 1) * H + 0.2, 9]); return rowOf(p[1]) / OH; };
const [hw, TW, TH] = [14.3, 38, 30];
const tileX = (cx - (TW / 2) * PPM) / OW, tw = TW * PPM, th = TH * PPM;
const floors = Array.from({ length: FLOORS }, (_, i) => [line(i + 2), line(i + 1)]);
for (let i = 0; i < FLOORS; i++) {
  const mid = ((floors[i][0] + floors[i][1]) / 2) * OH, top = Math.round(Math.min(OH - th, Math.max(0, mid - th / 2)));
  floors[i].push(top / OH);
  await full().extract({ left: Math.round(tileX * OW), top, width: tw, height: th }).resize(1800).webp({ quality: 80 }).toFile(`public/tower/floor-${i + 1}.webp`);
}
const r5 = (n) => +n.toFixed(5);
await writeFile("src/data/hero.json", JSON.stringify({
  width: FINAL, height: FH, tower: [r5((cx - hw * PPM) / OW), r5((cx + hw * PPM) / OW)], tile: { x: r5(tileX), w: r5(tw / OW), h: r5(th / OH) },
  floors: floors.map((f) => f.map(r5)),
}));
console.log("working size", OW, OH);

/* Pictures for the page: the tower for link previews, a run of terraces, and the empty lake. */
await mkdir("public/views", { recursive: true });
{
  const h = Math.round(OH * 0.96), w = Math.round(h * 1.6);
  await full().extract({ left: Math.min(OW - w, Math.round(cx - w * 0.6)), top: Math.round(OH * 0.02), width: w, height: h }).resize(1600, 1000).webp({ quality: 82 }).toFile("public/views/tower.webp");
  const tw2 = Math.round(23 * PPM), th2 = Math.round(29 * PPM);
  await full().extract({ left: Math.round(cx - 20 * PPM), top: Math.round(floors[14][0] * OH), width: tw2, height: th2 }).webp({ quality: 84 }).toFile("public/views/terrace.webp");
  await sharp(".work/raw/sky/dawn.jpg", { limitInputPixels: false }).extract({ left: 4300, top: 1100, width: 2400, height: 1350 }).webp({ quality: 82 }).toFile("public/views/lake.webp");
}

/* Views from the flats: a quarter turn of the lake seen from a hilltop, 60 degrees up to 30 down. */
await Promise.all([["day", 5100], ["eve", 5300]].map(([n, left]) => sharp(`.work/raw/sky/${n}.jpg`, { limitInputPixels: false }).extract({ left, top: 683, width: 2048, height: 2048 }).webp({ quality: 84 }).toFile(`public/tower/view-${n}.webp`)));
