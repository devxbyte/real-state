import { BufferAttribute, BufferGeometry, DynamicDrawUsage, MeshStandardMaterial, LinearFilter, SRGBColorSpace, Texture } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { PlanId } from "@/data/plans";
import { useStore } from "@/lib/store";
import { bakedLightmap, bakedVertexLight, LAMPS, loadBitmap, makeMaterial } from "./materials";

type Range = [number, number];
interface Entry { mat: string; count: number; indices: number; position: Range; normal: Range; uv: Range; uv1?: Range; day?: Range; eve?: Range; index: Range; rooms: [group: number, start: number, count: number][] }
export interface FlatMesh { name: string; geometry: BufferGeometry; material: MeshStandardMaterial; shell: boolean }
export interface Flat {
  meshes: FlatMesh[];
  setEvening: (on: boolean) => Promise<void>;
  /** Draws only what can be seen from one room. The balcony counts as the room after the last; null shows everything. */
  viewFrom: (room: number | null) => void;
}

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

const LEVEL: Record<string, [day: number, night: number]> = { glow: [0.5, 2.4], shade: [0, 1.7], cove: [0.3, 2.2], screen: [0.55, 0.85] };

async function load(id: PlanId): Promise<Flat> {
  const maps: Partial<Record<"day" | "eve", Promise<Texture>>> = {};
  const lightmap = (n: "day" | "eve") => (maps[n] ??= (() => {
    const t = new Texture();
    t.colorSpace = SRGBColorSpace;
    t.channel = 1;
    t.generateMipmaps = false;
    t.minFilter = t.magFilter = LinearFilter;
    return loadBitmap(t, `/flats/${id}-${n}.webp?v=4`, false);
  })());
  const [buf] = await Promise.all([
    fetch(`/flats/${id}.bin?v=4`).then((r) => {
      if (!r.ok) throw new Error(`Flat ${id}: ${r.status}`);
      return r.arrayBuffer();
    }),
    MeshoptDecoder.ready,
  ]);
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as { scale: [number, number]; vis: number[][]; meshes: Entry[] };
  const body = new Uint8Array(buf, 4 + n);
  const vtx = (r: Range, count: number, stride: number) => {
    const out = new Uint8Array(count * stride);
    MeshoptDecoder.decodeVertexBuffer(out, count, stride, body.subarray(r[0], r[0] + r[1]));
    return out.buffer;
  };
  const meshes: FlatMesh[] = [];
  const cull: { mesh: FlatMesh; rooms: Entry["rooms"]; all: BufferAttribute; some: BufferAttribute }[] = [];
  let breath = performance.now();
  for (const e of head.meshes) {
    // Hand the thread back every few milliseconds, so the zoom stays smooth meanwhile.
    if (performance.now() - breath > 7) { await new Promise((r) => setTimeout(r, 0)); breath = performance.now(); }
    const g = new BufferGeometry();
    // Millimetre integers back to metres; four-wide for alignment.
    const mm = new Int16Array(vtx(e.position, e.count, 8));
    const pos = new Float32Array(e.count * 3);
    for (let i = 0; i < e.count; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = mm[i * 4 + k] / 1000;
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("normal", new BufferAttribute(new Int8Array(vtx(e.normal, e.count, 4)), 4, true));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(vtx(e.uv, e.count, 8)), 2));
    if (e.uv1) g.setAttribute("uv1", new BufferAttribute(new Float32Array(vtx(e.uv1, e.count, 8)), 2));
    if (e.day && e.eve) {
      g.setAttribute("giDay", new BufferAttribute(new Uint8Array(vtx(e.day, e.count, 4)), 4, true));
      g.setAttribute("giEve", new BufferAttribute(new Uint8Array(vtx(e.eve, e.count, 4)), 4, true));
    }
    const idx = new Uint8Array(e.indices * 4);
    MeshoptDecoder.decodeIndexBuffer(idx, e.indices, 4, body.subarray(e.index[0], e.index[0] + e.index[1]));
    const u32 = new Uint32Array(idx.buffer);
    const all = new BufferAttribute(e.count < 65536 ? Uint16Array.from(u32) : u32, 1);
    g.setIndex(all);
    g.computeBoundingSphere();
    const shell = !!e.uv1;
    const material = makeMaterial(e.mat);
    if (shell) bakedLightmap(material);
    else bakedVertexLight(material, head.scale);
    const mesh = { name: e.mat, geometry: g, material, shell };
    meshes.push(mesh);
    cull.push({ mesh, rooms: e.rooms, all, some: new BufferAttribute(all.array.slice(), 1).setUsage(DynamicDrawUsage) });
  }
  let seen: number | null = null;
  const flat: Flat = {
    meshes,
    async setEvening(on) {
      const t = await lightmap(on ? "eve" : "day");
      for (const m of meshes) {
        if (m.shell) {
          m.material.lightMap = t;
          m.material.lightMapIntensity = head.scale[on ? 1 : 0];
        } else if (LAMPS.has(m.name)) m.material.emissiveIntensity = LEVEL[m.name][on ? 1 : 0];
      }
    },
    viewFrom(room) {
      if (room === seen) return;
      seen = room;
      const keep = room === null ? null : new Set(head.vis[room]);
      for (const { mesh, rooms, all, some } of cull) {
        const g = mesh.geometry;
        if (!keep) { g.setIndex(all); g.setDrawRange(0, Infinity); continue; }
        let n = 0;
        for (const [group, start, count] of rooms) if (keep.has(group)) { some.array.set(all.array.subarray(start, start + count), n); n += count; }
        some.clearUpdateRanges();
        some.addUpdateRange(0, n);
        some.needsUpdate = true;
        g.setIndex(some);
        g.setDrawRange(0, n);
      }
    },
  };
  await flat.setEvening(useStore.getState().evening);
  return flat;
}
