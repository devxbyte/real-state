/**
 * Downloads CC0 models and textures from Poly Haven, reduces them for the web and
 * writes public/tex/*.webp plus .work/models.json, which the bake reads.
 */
import { mkdir, writeFile, readFile, access } from "node:fs/promises";
import { dirname, join } from "node:path";
import sharp from "sharp";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, flatten, join as joinPrims, simplify, weld, prune, transformPrimitive } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";

const MODELS = {
  lounge: ["mid_century_lounge_chair", 0.6],
  coffeeRound: ["coffee_table_round_01", 0.6],
  coffeeRect: ["modern_coffee_table_01", 0.6],
  side: ["side_table_01", 1],
  sideboard: ["modern_wooden_cabinet", 0.12, 0.02],
  plant: ["potted_plant_02", 0.08, 0.03],
  plantSmall: ["potted_plant_04", 0.6],
  pendant: ["modern_ceiling_lamp_01", 0.5],
  vase: ["ceramic_vase_01", 0.6],
  bowl: ["wooden_bowl_01", 0.2],
  outdoorSet: ["outdoor_table_chair_set_01", 0.7],
  deskLamp: ["desk_lamp_arm_01", 0.25],
};
/** Colour maps are graded to a target mean colour: [asset, mean, contrast]. */
const TEXTURES = {
  walnut: ["fine_grained_wood"],
  oak: ["laminate_floor_02", [192, 160, 124], 1.1],
  parquet: ["herringbone_parquet", [194, 163, 128], 1.15],
  boucle: ["curly_teddy_natural", [234, 228, 218], 1.3],
  linen: ["rough_linen", [232, 232, 232], 1.2],
};

const RAW = ".work/raw";
const get = async (url, file) => {
  try { await access(file); return; } catch {}
  await mkdir(dirname(file), { recursive: true });
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  await writeFile(file, Buffer.from(await r.arrayBuffer()));
};
const files = async (id) => (await fetch(`https://api.polyhaven.com/files/${id}`)).json();

await mkdir("public/tex", { recursive: true });
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

async function model(key, [id, ratio, error = 0.004]) {
  const f = await files(id);
  const g = f.gltf["1k"].gltf;
  const dir = join(RAW, id);
  await Promise.all([get(g.url, join(dir, "m.gltf")), ...Object.entries(g.include).map(([p, v]) => get(v.url, join(dir, p)))]);
  const doc = await io.read(join(dir, "m.gltf"));
  await doc.transform(dedup(), flatten(), joinPrims(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error }), prune());
  const parts = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    for (const prim of mesh.listPrimitives()) {
      transformPrimitive(prim, node.getWorldMatrix());
      const mat = prim.getMaterial();
      const name = `${key}_${parts.length}`;
      const save = async (tex, suffix, size) => {
        if (!tex) return false;
        await sharp(Buffer.from(tex.getImage())).resize(size, size).webp({ quality: 80 }).toFile(`public/tex/${name}_${suffix}.webp`);
        return true;
      };
      const base = mat.getBaseColorTexture();
      let avg = mat.getBaseColorFactor().slice(0, 3);
      if (base) avg = (await sharp(Buffer.from(base.getImage())).removeAlpha().stats()).channels.slice(0, 3).map((c) => ((c.mean / 255) ** 2.2));
      const big = ["lounge", "sideboard", "plant"].includes(key) ? 1024 : 512;
      const arr = (s) => { const a = prim.getAttribute(s); const o = []; const e = []; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, e); o.push(...e); } return o; };
      parts.push({
        name,
        map: await save(base, "d", big),
        arm: await save(mat.getMetallicRoughnessTexture(), "r", 512),
        nor: await save(mat.getNormalTexture(), "n", 512),
        alpha: mat.getAlphaMode() !== "OPAQUE",
        color: mat.getBaseColorFactor(), rough: mat.getRoughnessFactor(), metal: mat.getMetallicFactor(),
        avg,
        position: arr("POSITION"), normal: arr("NORMAL"), uv: arr("TEXCOORD_0"),
        index: Array.from(prim.getIndices().getArray()),
      });
    }
  }
  const all = parts.flatMap((p) => p.position);
  const b = [0, 1, 2].map((a) => { let lo = 1e9, hi = -1e9; for (let i = a; i < all.length; i += 3) { lo = Math.min(lo, all[i]); hi = Math.max(hi, all[i]); } return `${lo.toFixed(2)}..${hi.toFixed(2)}`; });
  console.log(key, parts.map((p) => `${p.position.length / 3}v`).join("+"), "bounds", b.join(" "));
  return [key, parts];
}
async function texture(key, [id, mean, contrast]) {
  const f = await files(id);
  for (const [map, suffix] of [["Diffuse", "d"], ["Rough", "r"], ["nor_gl", "n"]]) {
    const url = f[map]["1k"].jpg.url;
    const file = join(RAW, id, `${suffix}.jpg`);
    await get(url, file);
    const img = sharp(await readFile(file)).resize(suffix === "r" ? 512 : 1024);
    if (suffix === "d" && mean) { const { channels } = await sharp(file).stats(); img.linear([contrast, contrast, contrast], mean.map((m, i) => m - channels[i].mean * contrast)); }
    await img.webp({ quality: 80 }).toFile(`public/tex/${key}_${suffix}.webp`);
  }
}
const [models] = await Promise.all([
  Promise.all(Object.entries(MODELS).map(([k, v]) => model(k, v))),
  ...Object.entries(TEXTURES).map(([k, v]) => texture(k, v)),
]);
await writeFile(".work/models.json", JSON.stringify(Object.fromEntries(models)));
