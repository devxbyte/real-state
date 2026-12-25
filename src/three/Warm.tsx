"use client";
import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { Group, Mesh, type Texture } from "three";
import { planOfFloor } from "@/data/tower";
import { calm } from "@/lib/calm";
import { useStore } from "@/lib/store";
import { loadFlat } from "./flat";
import { outlook } from "./World";

/** Gets the likeliest flat ready while the visitor is still looking at the tower: data, shaders and textures. */
export function Warm() {
  const { gl, scene, camera } = useThree();
  const floor = useStore((s) => s.hover ?? s.floor);
  const id = planOfFloor(floor);
  useEffect(() => {
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    let live = true;
    (async () => {
      // Let the page itself settle first.
      await new Promise((r) => setTimeout(r, document.readyState === "complete" ? 250 : 1500));
      await calm();
      if (!live) return;
      const view = await outlook(floor, useStore.getState().evening);
      if (live && useStore.getState().mode === "tower") gl.initTexture(view);
      const flat = await loadFlat(id);
      const group = new Group();
      for (const m of flat.meshes) { const q = new Mesh(m.geometry, m.material); q.receiveShadow = true; group.add(q); }
      await calm();
      if (!live) return;
      await gl.compileAsync(group, camera, scene);
      const maps = new Set<Texture>();
      for (const { material: m } of flat.meshes) for (const t of [m.map, m.normalMap, m.roughnessMap, m.lightMap, m.emissiveMap]) if (t) maps.add(t);
      for (const t of maps) {
        await calm();
        if (!live || useStore.getState().mode !== "tower") return;
        if (t.image) gl.initTexture(t);
      }
    })().catch(() => {});
    return () => { live = false; };
    // One flat type spans a run of floors, so a new floor within it needs nothing more.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, gl, scene, camera]);
  return null;
}
