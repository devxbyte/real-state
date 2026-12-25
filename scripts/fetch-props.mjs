/**
 * Downloads small CC0 objects from Poly Haven and packs them onto one shared texture
 * sheet, so a room full of objects costs a single draw. Writes public/tex/props_d.webp,
 * props_r.webp and .work/props.json, which the bake reads.
 */
import { access, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import sharp from "sharp";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, flatten, join as joinPrims, prune, simplify, transformPrimitive, weld } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";

/** Asset and the number of triangles to keep. */
const PROPS = {
  tea: ["tea_set_01", 1600], alarm: ["alarm_clock_01", 700], vaseBrass: ["brass_vase_01", 700], vaseTall: ["ceramic_vase_02", 600], vaseRound: ["ceramic_vase_03", 600],
  apple: ["food_apple_01", 160], pomegranate: ["food_pomegranate_01", 200], diya: ["brass_diya_lantern", 900], elephant: ["carved_wooden_elephant", 1200], photo: ["standing_picture_frame_01", 300],
  chopping: ["wooden_cutting_board", 200], basket: ["wicker_basket_01", 1100], laptop: ["classic_laptop", 900], potBrass: ["brass_pot_01", 600], chess: ["chess_set", 2200], ottoman: ["Ottoman_01", 900],
};
const N = 4, CELL = 512, GAP = 6;
const get = async (url, file) => { try { await access(file); return; } catch {} await mkdir(dirname(file), { recursive: true }); const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); await writeFile(file, Buffer.from(await r.arrayBuffer())); };
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), sheet = { d: [], r: [] }, out = {}, avg = [];
await Promise.all(Object.entries(PROPS).map(async ([key, [id, keep]], n) => {
  const f = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json(), g = f.gltf["1k"].gltf, dir = join(".work/raw", id);
  await Promise.all([get(g.url, join(dir, "m.gltf")), ...Object.entries(g.include).map(([p, v]) => get(v.url, join(dir, p)))]);
  const doc = await io.read(join(dir, "m.gltf"));
  await doc.transform(dedup(), flatten(), joinPrims(), weld());
  const count = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + p.getIndices().getCount() / 3, 0);
  if (count > keep) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: keep / count, error: 0.04 }), prune());
  const mats = doc.getRoot().listMaterials(), cols = Math.ceil(Math.sqrt(mats.length)), size = Math.floor((CELL - GAP * 2) / cols), m = { name: "props", map: true, arm: true, nor: false, alpha: false, color: [1, 1, 1, 1], rough: 1, metal: 1, position: [], normal: [], uv: [], index: [] };
  const place = async (tex, to, k, plain) => { const left = (n % N) * CELL + GAP + (k % cols) * size, top = Math.floor(n / N) * CELL + GAP + Math.floor(k / cols) * size; sheet[to].push({ input: tex ? await sharp(Buffer.from(tex.getImage())).removeAlpha().resize(size, size).png().toBuffer() : await sharp({ create: { width: size, height: size, channels: 3, background: plain } }).png().toBuffer(), left, top }); };
  for (let k = 0; k < mats.length; k++) { await place(mats[k].getBaseColorTexture(), "d", k, "#b0a898"); await place(mats[k].getMetallicRoughnessTexture(), "r", k, { r: 0, g: 160, b: 0 }); }
  for (const node of doc.getRoot().listNodes()) for (const prim of node.getMesh()?.listPrimitives() ?? []) {
    transformPrimitive(prim, node.getWorldMatrix());
    const k = mats.indexOf(prim.getMaterial()), base = m.position.length / 3, e = [];
    const [P, Q, U] = ["POSITION", "NORMAL", "TEXCOORD_0"].map((s) => prim.getAttribute(s));
    for (let i = 0; i < P.getCount(); i++) {
      m.position.push(...P.getElement(i, e)); m.normal.push(...Q.getElement(i, e)); if (U) U.getElement(i, e); else e[0] = e[1] = 0.5;
      const w = (v) => (v < 0 || v > 1 ? v - Math.floor(v) : v);
      m.uv.push(((n % N) * CELL + GAP + (k % cols) * size + 1 + w(e[0]) * (size - 2)) / (N * CELL), (Math.floor(n / N) * CELL + GAP + Math.floor(k / cols) * size + 1 + w(e[1]) * (size - 2)) / (N * CELL));
    }
    for (const i of prim.getIndices().getArray()) m.index.push(i + base);
  }
  // Stand every object on the floor, centred.
  const b = [0, 1, 2].map((a) => { let lo = 1e9, hi = -1e9; for (let i = a; i < m.position.length; i += 3) { lo = Math.min(lo, m.position[i]); hi = Math.max(hi, m.position[i]); } return [lo, hi]; });
  for (let i = 0; i < m.position.length; i++) m.position[i] -= i % 3 === 1 ? b[1][0] : (b[i % 3][0] + b[i % 3][1]) / 2;
  const st = await sharp(sheet.d.find((q) => q.left === (n % N) * CELL + GAP && q.top === Math.floor(n / N) * CELL + GAP).input).stats(); avg.push(st.channels.slice(0, 3).map((c) => (c.mean / 255) ** 2.2));
  out[key] = [m]; console.log(key, m.index.length / 3, "triangles", b.map(([l, h]) => (h - l).toFixed(2)).join(" x "), mats.length > 1 ? `${mats.length} materials` : "");
}));
for (const [m] of Object.values(out)) m.avg = [0, 1, 2].map((k) => avg.reduce((s, a) => s + a[k], 0) / avg.length);
for (const [k, list] of Object.entries(sheet)) await sharp({ create: { width: N * CELL, height: N * CELL, channels: 3, background: k === "r" ? { r: 0, g: 180, b: 0 } : "#8a8070" } }).composite(list).webp({ quality: 80 }).toFile(`public/tex/props_${k}.webp`);
await writeFile(".work/props.json", JSON.stringify(out));
