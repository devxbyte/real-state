/**
 * Builds the hero photograph set from the rendered tower and the city behind it.
 *
 * The render holds six storeys that repeat every four, so rows are reused to reach
 * 22 floors. Writes public/skyline/tower.webp, one sharp tile per floor, the views from
 * the flats, and src/data/hero.json with the position of every storey.
 *
 * With TIME=day it writes the same photograph by daylight, as tower-day.webp and its tiles.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { CAM, H, LOBBY, RISE, VIEW, project } from "./tower-camera.mjs";

const FLOORS = 22, PPM = 32; // working pixels per metre
const FINAL = 3200;
const DAY = process.env.TIME === "day", TAIL = DAY ? "-day" : "";
const raw = (s) => s.raw().toBuffer({ resolveWithObject: true });

async function layer(name) {
  const m = JSON.parse(await readFile(`.work/tower/${name}${TAIL}.json`, "utf8")), v = CAM.views[name];
  const { data, info } = await raw(sharp(`.work/tower/${name}${TAIL}.png`).resize(Math.round((v.x1 - v.x0) * PPM), Math.round((v.y1 - v.y0) * PPM), { fit: "fill" }));
  if (m.scale < PPM) console.log(`${name}: draft render`);
  return { d: data, w: info.width, h: info.height, ...v };
}
const [up, low] = await Promise.all([layer("storeys"), layer("base")]);

/* Picture frame: the tower stands on the ground line of the city render. */
const TOWER_M = FLOORS * RISE + LOBBY + 8;
const HM = VIEW.y1 - VIEW.y0, OH = Math.round(HM * PPM), OW = Math.round((VIEW.x1 - VIEW.x0) * PPM);
const { data: out } = await raw(sharp(`.work/city/hero-${DAY ? "day" : "night"}.png`).removeAlpha().resize(OW, OH, { fit: "fill", kernel: "cubic" }));
// Street trees, lamps and cars that stand in front of the plot.
const { data: before, info: bi } = await raw(sharp(`.work/city/hero-front${TAIL}.png`).resize(OW, OH, { fit: "fill" }).extractChannel(0));
const foot = -1.5; // screen height of the hedge at the front of the plot
const cx = Math.round(VIEW.at * OW), rowOf = (v) => Math.round((VIEW.y1 - v) * PPM);

const src = (layer, x, v) => { const X = Math.round((x - layer.x0) * PPM), Y = Math.round((layer.y1 - v) * PPM); return X < 0 || Y < 0 || X >= layer.w || Y >= layer.h ? -1 : (Y * layer.w + X) * 4; };
const lift = (FLOORS - 6) * RISE, split = LOBBY + 1.12 * RISE;
/** Colour index for a point on the finished tower, in screen metres. */
function sample(x, v) {
  // The garden falls away towards its ends.
  if (v < split) return [low, src(low, x, v + (Math.max(0, Math.abs(x) - 24) / 12) ** 1.6 * 9)];
  let u = v;
  if (v - lift > LOBBY + 4.12 * RISE) u = v - lift;
  else while (u >= LOBBY + 5.12 * RISE) u -= 4 * RISE;
  return [up, src(up, x, u)];
}
const half = Math.round(36 * PPM), topRow = Math.floor(rowOf(TOWER_M + 1)), footRow = rowOf(foot);
const glow = Buffer.alloc(OW * OH * 3);
for (let y = Math.max(0, topRow); y < footRow; y++) {
  const v = VIEW.y1 - y / PPM;
  for (let X = -half; X < half; X++) {
    const ox = cx + X; if (ox < 0 || ox >= OW) continue;
    const [l, i] = sample(X / PPM, v); if (i < 0) continue;
    const a = (l.d[i + 3] / 255) * (1 - before[(y * OW + ox) * bi.channels] / 255); if (!a) continue;
    const o = (y * OW + ox) * 3;
    for (let k = 0; k < 3; k++) out[o + k] = out[o + k] * (1 - a) + l.d[i + k] * a;
    for (let k = 0; k < 3; k++) glow[o + k] = Math.max(0, l.d[i + k] - 120) * 1.7 * a;
  }
}
/* Lens glow around the lit rooms, close and wide. */
if (!DAY) for (const [sigma, k] of [[0.35, 0.22], [2.4, 0.34]]) {
  const shrink = sigma > 1 ? 8 : 2, w = Math.round(OW / shrink), h = Math.round(OH / shrink);
  const small = await sharp(glow, { raw: { width: OW, height: OH, channels: 3 }, limitInputPixels: false }).resize(w, h, { fit: "fill" }).blur((sigma * PPM) / shrink).raw().toBuffer();
  const soft = await sharp(small, { raw: { width: w, height: h, channels: 3 } }).resize(OW, OH, { fit: "fill", kernel: "cubic" }).raw().toBuffer();
  for (let i = 0; i < out.length; i++) out[i] = 255 - ((255 - out[i]) * (255 - soft[i] * k)) / 255;
}
const full = () => sharp(out, { raw: { width: OW, height: OH, channels: 3 }, limitInputPixels: false });
const FH = Math.round((FINAL * OH) / OW);
await mkdir("public/skyline", { recursive: true });
await full().resize(FINAL, FH).sharpen({ sigma: 0.6 }).webp({ quality: 84 }).toFile(`public/skyline/tower${TAIL}.webp`);

/* Storey lines, measured at the middle of the front edge. */
const line = (f) => { const p = project([-3, LOBBY + (f - 1) * H + 0.2, 9]); return rowOf(p[1]) / OH; };
const [hw, TW, TH] = [14.3, 38, 30];
const tileX = (cx - (TW / 2) * PPM) / OW, tw = TW * PPM, th = TH * PPM;
const floors = Array.from({ length: FLOORS }, (_, i) => [line(i + 2), line(i + 1)]);
for (let i = 0; i < FLOORS; i++) {
  const mid = ((floors[i][0] + floors[i][1]) / 2) * OH, top = Math.round(Math.min(OH - th, Math.max(0, mid - th / 2)));
  floors[i].push(top / OH);
  await full().extract({ left: Math.round(tileX * OW), top, width: tw, height: th }).webp({ quality: 80 }).toFile(`public/skyline/floor-${i + 1}${TAIL}.webp`);
}
if (DAY) process.exit(0);
const r5 = (n) => +n.toFixed(5);
await writeFile("src/data/hero.json", JSON.stringify({
  width: FINAL, height: FH, tower: [r5((cx - hw * PPM) / OW), r5((cx + hw * PPM) / OW)], tile: { x: r5(tileX), w: r5(tw / OW), h: r5(th / OH) },
  floors: floors.map((f) => f.map(r5)),
}));
console.log("working size", OW, OH);

/* Pictures for the page: the tower for link previews, a run of terraces, and the skyline. */
await mkdir("public/scenes", { recursive: true });
{
  const h = Math.round(OH * 0.96), w = Math.round(h * 1.6);
  await full().extract({ left: Math.min(OW - w, Math.round(cx - w * 0.6)), top: Math.round(OH * 0.02), width: w, height: h }).resize(1600, 1000).webp({ quality: 82 }).toFile("public/scenes/tower.webp");
  const tw2 = Math.round(23 * PPM), th2 = Math.round(29 * PPM);
  await full().extract({ left: Math.round(cx - 20 * PPM), top: Math.round(floors[14][0] * OH), width: tw2, height: th2 }).webp({ quality: 84 }).toFile("public/scenes/terrace.webp");
  await sharp(".work/city/hero-night.png").extract(await (async () => { const { width: w, height: h } = await sharp(".work/city/hero-night.png").metadata(); return { left: 0, top: Math.round(h * 0.25), width: Math.round(w * 0.62), height: Math.round(h * 0.68) }; })()).resize(2200).webp({ quality: 80 }).toFile("public/scenes/city.webp");
}

/* Views from the flats, seen all the way round from a low and a high floor. */
if (!process.env.DRAFT) for (const n of ["low-night", "high-night", "low-day", "high-day"]) for (const [size, tail] of [[5120, ""], [2560, "-s"]]) await sharp(`.work/city/${n}.png`).resize(size).webp({ quality: 78 }).toFile(`public/skyline/city-${n}${tail}.webp`);
