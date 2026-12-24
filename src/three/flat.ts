import { BufferAttribute, BufferGeometry, MeshStandardMaterial, SRGBColorSpace, Texture, TextureLoader } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { PlanId } from "@/data/plans";
import { bakedLightmap, bakedVertexLight, LAMPS, makeMaterial } from "./materials";

type Range = [number, number];
interface Entry { mat: string; count: number; indices: number; position: Range; normal: Range; uv: Range; uv1?: Range; day?: Range; eve?: Range; index: Range }
export interface FlatMesh { name: string; geometry: BufferGeometry; material: MeshStandardMaterial; shell: boolean }
export interface Flat { meshes: FlatMesh[]; setEvening: (on: boolean) => void }

const cache = new Map<PlanId, Promise<Flat>>();
export function loadFlat(id: PlanId) {
  let p = cache.get(id);
  if (!p) {
    p = load(id);
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return p;
}

async function load(id: PlanId): Promise<Flat> {
  const loader = new TextureLoader();
  const map = async (n: string) => {
    const t: Texture = await loader.loadAsync(`/flats/${id}-${n}.webp`);
    t.colorSpace = SRGBColorSpace;
    t.flipY = false;
    t.channel = 1;
    t.generateMipmaps = false;
    t.minFilter = t.magFilter;
    return t;
  };
  const [buf, day, eve] = await Promise.all([
    fetch(`/flats/${id}.bin`).then((r) => {
      if (!r.ok) throw new Error(`Flat ${id}: ${r.status}`);
      return r.arrayBuffer();
    }),
    map("day"),
    map("eve"),
    MeshoptDecoder.ready,
  ]);
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as { scale: [number, number]; meshes: Entry[] };
  const body = new Uint8Array(buf, 4 + n);
  const vtx = (r: Range, count: number, stride: number) => {
    const out = new Uint8Array(count * stride);
    MeshoptDecoder.decodeVertexBuffer(out, count, stride, body.subarray(r[0], r[0] + r[1]));
    return out.buffer;
  };
  const meshes: FlatMesh[] = head.meshes.map((e) => {
    const g = new BufferGeometry();
    // Millimetre integers back to metres; four-wide for alignment.
    const mm = new Int16Array(vtx(e.position, e.count, 8));
    const pos = new Float32Array(e.count * 3);
    for (let i = 0; i < e.count; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = mm[i * 4 + k] / 1000;
    g.setAttribute("position", new BufferAttribute(pos, 3));
    const nn = new Int8Array(vtx(e.normal, e.count, 4));
    g.setAttribute("normal", new BufferAttribute(nn, 4, true));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(vtx(e.uv, e.count, 8)), 2));
    if (e.uv1) g.setAttribute("uv1", new BufferAttribute(new Float32Array(vtx(e.uv1, e.count, 8)), 2));
    if (e.day && e.eve) {
      g.setAttribute("giDay", new BufferAttribute(new Uint8Array(vtx(e.day, e.count, 4)), 4, true));
      g.setAttribute("giEve", new BufferAttribute(new Uint8Array(vtx(e.eve, e.count, 4)), 4, true));
    }
    const idx = new Uint8Array(e.indices * 4);
    MeshoptDecoder.decodeIndexBuffer(idx, e.indices, 4, body.subarray(e.index[0], e.index[0] + e.index[1]));
    const u32 = new Uint32Array(idx.buffer);
    g.setIndex(new BufferAttribute(e.count < 65536 ? Uint16Array.from(u32) : u32, 1));
    const shell = !!e.uv1;
    const material = makeMaterial(e.mat);
    if (shell) {
      material.lightMap = day;
      material.lightMapIntensity = head.scale[0];
      bakedLightmap(material);
    } else bakedVertexLight(material, head.scale);
    return { name: e.mat, geometry: g, material, shell };
  });
  return {
    meshes,
    setEvening(on) {
      for (const m of meshes) {
        if (m.shell) {
          m.material.lightMap = on ? eve : day;
          m.material.lightMapIntensity = head.scale[on ? 1 : 0];
        } else if (LAMPS.has(m.name)) m.material.emissiveIntensity = on ? (m.name === "glow" ? 2.4 : 1.7) : 0;
      }
    },
  };
}
