"use client";
import { useEffect, useMemo, useState } from "react";
import { useThree } from "@react-three/fiber";
import { CircleGeometry, CubeCamera, DoubleSide, FrontSide, type BufferGeometry, HalfFloatType, InstancedMesh, Matrix4, MeshBasicMaterial, MeshStandardMaterial, PMREMGenerator, type Scene, type WebGLRenderer, WebGLCubeRenderTarget, type WebGLRenderTarget } from "three";
import { PLANS, STOREY, type PlanId } from "@/data/plans";
import { floorY, planOfFloor, toWorld, UNITS } from "@/data/tower";
import { downlights } from "@/geometry/furniture";
import { useStore } from "@/lib/store";
import { bakedMix, LAMPS, tex } from "./materials";
import { loadFlat, type Flat } from "./flat";
import { outlook } from "./World";
import { coreGeometry } from "./core";
import { sectionCaps, shadowCaster, storeyGeometry, type Part } from "./tower-geometry";

/** The opened storey: every flat on it, furnished, plus the lift lobby and clear glass. */
/** What a point in the scene sees all round, ready to be reflected. */
function capture(gl: WebGLRenderer, scene: Scene, x: number, y: number, z: number) {
  const cube = new WebGLCubeRenderTarget(256, { type: HalfFloatType });
  const cam = new CubeCamera(0.1, 700, cube);
  cam.position.set(x, y, z);
  cam.updateMatrixWorld();
  cam.update(gl, scene);
  const pmrem = new PMREMGenerator(gl);
  const target = pmrem.fromCubemap(cube.texture);
  pmrem.dispose();
  cube.dispose();
  return target;
}

export function OpenFloor() {
  const mode = useStore((s) => s.mode);
  const floor = useStore((s) => s.floor);
  const unitId = useStore((s) => s.unit);
  const wish = useStore((s) => s.evening);
  const evening = useStore((s) => s.lit);
  const { gl, scene, invalidate } = useThree();
  const id: PlanId = planOfFloor(floor);
  const [flat, setFlat] = useState<{ id: PlanId; data: Flat } | null>(null);
  const dive = useStore((s) => s.dive);
  const wanted = mode !== "tower" || dive !== null;

  useEffect(() => {
    if (!wanted) return;
    let live = true;
    useStore.getState().set({ loading: true });
    loadFlat(id)
      .then((data) => {
        if (!live) return;
        setFlat({ id, data });
        useStore.getState().set({ loading: false });
      })
      .catch(() => live && useStore.getState().set({ loading: false, mode: "tower" }));
    return () => { live = false; };
  }, [id, wanted]);

  const data = flat?.id === id ? flat.data : null;

  useEffect(() => {
    if (!data) return;
    let live = true;
    outlook(floor, wish).catch(() => {}).then(() => { if (live) return data.setEvening(wish); }).then(() => {
      if (!live) return;
      bakedMix.value = wish ? 1 : 0;
      useStore.getState().set({ lit: wish });
      gl.shadowMap.needsUpdate = true;
      invalidate();
    }, () => {});
    return () => { live = false; };
  }, [data, wish, floor, mode, unitId, gl, invalidate]);

  const mirrors = useMemo(() => new Map<string, WebGLRenderTarget>(), []);
  const room = useStore((s) => s.room);
  // Reflections indoors come from the room itself, captured once per light set.
  useEffect(() => {
    if (!data || mode !== "walk" || !unitId) return;
    let target: WebGLRenderTarget | null = null;
    const timer = setTimeout(() => {
      const unit = UNITS.find((u) => u.id === unitId)!;
      const plan = PLANS[unit.plan];
      const living = plan.rooms.find((r) => r.id === "living")!;
      const [x, z] = toWorld(unit.place, (living.x0 + living.x1) / 2, (living.z0 + living.z1) / 2);
      target = capture(gl, scene, x, floorY(floor) + 1.5, z);
      for (const m of data.meshes) if (m.material.name !== "mirror" || !mirrors.size) m.material.envMap = target.texture;
      invalidate();
    }, 700);
    return () => {
      clearTimeout(timer);
      for (const m of data.meshes) m.material.envMap = null;
      target?.dispose();
      mirrors.forEach((t) => t.dispose());
      mirrors.clear();
    };
  }, [data, mode, unitId, floor, evening, gl, scene, mirrors, invalidate]);

  // A bathroom or dressing mirror shows its own room, captured the first time someone walks in.
  useEffect(() => {
    if (!data || mode !== "walk" || !unitId) return;
    const unit = UNITS.find((u) => u.id === unitId)!, plan = PLANS[unit.plan];
    const b = plan.rooms.find((q) => q.name === room);
    if (!b || !plan.items.some((i) => (i.k === "vanity" || i.k === "dressing") && i.x > b.x0 && i.x < b.x1 && i.z > b.z0 && i.z < b.z1)) return;
    const timer = setTimeout(() => {
      let t = mirrors.get(b.id);
      if (!t) {
        const [x, z] = toWorld(unit.place, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
        mirrors.set(b.id, (t = capture(gl, scene, x, floorY(floor) + 1.5, z)));
      }
      for (const m of data.meshes) if (m.material.name === "mirror") m.material.envMap = t.texture;
      invalidate();
    }, 120);
    return () => clearTimeout(timer);
  }, [data, mode, unitId, room, floor, evening, gl, scene, mirrors, invalidate]);

  const extras = useMemo(() => {
    const caps = sectionCaps(id);
    const caster = shadowCaster(id);
    const core = coreGeometry(id);
    const { glass, ...skin } = storeyGeometry(id);
    const spots = downlights(PLANS[id]);
    const disc = new CircleGeometry(0.055, 14);
    disc.rotateX(Math.PI / 2);
    const lights = new InstancedMesh(disc, new MeshBasicMaterial({ color: "#fff1dc", toneMapped: false }), spots.length);
    spots.forEach((p, i) => lights.setMatrixAt(i, new Matrix4().makeTranslation(...p)));
    return { caps, caster, core, glass: glass!, skin, lights };
  }, [id]);
  const skin = useMemo<Record<Exclude<Part, "glass">, MeshStandardMaterial>>(() => ({
    wall: new MeshStandardMaterial({ color: "#d8d3c8", roughness: 0.92, envMapIntensity: 0.6 }),
    slab: new MeshStandardMaterial({ color: "#dedad1", roughness: 0.8, envMapIntensity: 0.6 }),
    frame: new MeshStandardMaterial({ color: "#1d1c1d", roughness: 0.42, metalness: 0.5 }),
    rail: new MeshStandardMaterial({ color: "#b9cdd2", roughness: 0.05, transparent: true, opacity: 0.16, side: DoubleSide, depthWrite: false }),
    screen: new MeshStandardMaterial({ color: "#8a6a4c", roughness: 0.9, map: tex("slats", true), alphaTest: 0.5, side: DoubleSide }),
    lantern: new MeshStandardMaterial({ color: "#d6cfc2", roughness: 0.9, emissive: "#ff9d4a", emissiveIntensity: 0 }),
  }), []);
  useEffect(() => { skin.lantern.emissiveIntensity = evening ? 1.1 : 0.12; invalidate(); }, [skin, evening, invalidate]);
  // The whole storey is drawn from above; indoors the camera rig narrows it to the rooms in view.
  useEffect(() => { if (data && mode === "floor") { data.viewFrom(null); invalidate(); } }, [data, mode, invalidate]);
  const mats = useMemo(() => ({
    unseen: new MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: FrontSide }),
    cap: new MeshStandardMaterial({ color: "#cfc9be", roughness: 0.9, envMapIntensity: 0.3 }),
    core: new MeshBasicMaterial({ vertexColors: true }),
    glass: new MeshStandardMaterial({ color: "#dfeef2", roughness: 0.03, metalness: 0, transparent: true, opacity: 0.1, depthWrite: false }),
  }), []);

  if (!wanted || !data) return null;
  const units = UNITS.filter((u) => u.floor === floor);
  return (
    <group position-y={floorY(floor)}>
      {units.map((u) => {
        const chosen = u.id === unitId;
        if (mode === "walk" && !chosen) return null;
        return (
          <group key={u.id} position={[u.place.ox, 0, u.place.oz]} scale={[u.place.sx, 1, u.place.sz]}>
            {data.meshes.map((m) => (
              <mesh key={m.name} geometry={m.geometry} material={m.material} castShadow={!m.shell && !LAMPS.has(m.name) && m.name !== "showerglass" && m.name !== "curtain"} receiveShadow />
            ))}
            <mesh geometry={extras.caster} material={mats.unseen} castShadow />
            {mode === "floor" && <mesh geometry={extras.caps} material={mats.cap} />}
            {mode === "walk" && <primitive object={extras.lights} visible={evening} />}
          </group>
        );
      })}
      <mesh geometry={extras.glass} material={mats.glass} />
      {(Object.entries(extras.skin) as [Exclude<Part, "glass">, BufferGeometry][]).map(([part, g]) => (
        <group key={part}>
          <mesh geometry={g} material={skin[part]} castShadow={part !== "rail" && part !== "lantern"} receiveShadow={part !== "rail"} />
          {/* From indoors, the balcony overhead still frames the view. */}
          {mode === "walk" && ["slab", "frame", "rail"].includes(part) && <mesh geometry={g} material={skin[part]} position-y={STOREY} />}
        </group>
      ))}
      {mode === "floor" && <mesh geometry={extras.core} material={mats.core} />}
    </group>
  );
}
/** True once the chosen storey can be shown, so the tower never opens onto nothing. */
export const flatReady = (floor: number) => loadFlat(planOfFloor(floor));
