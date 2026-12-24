"use client";
import { useEffect, useMemo, useState } from "react";
import { useThree } from "@react-three/fiber";
import { CircleGeometry, CubeCamera, DoubleSide, FrontSide, type BufferGeometry, HalfFloatType, InstancedMesh, Matrix4, MeshBasicMaterial, MeshStandardMaterial, PMREMGenerator, WebGLCubeRenderTarget, type WebGLRenderTarget } from "three";
import { PLANS, STOREY, type PlanId } from "@/data/plans";
import { floorY, planOfFloor, toWorld, UNITS } from "@/data/tower";
import { downlights } from "@/geometry/furniture";
import { useStore } from "@/lib/store";
import { bakedMix, LAMPS, tex } from "./materials";
import { loadFlat, type Flat } from "./flat";
import { coreGeometry, sectionCaps, shadowCaster, storeyGeometry, type Part } from "./tower-geometry";

/** The opened storey: every flat on it, furnished, plus the lift lobby and clear glass. */
export function OpenFloor() {
  const mode = useStore((s) => s.mode);
  const floor = useStore((s) => s.floor);
  const unitId = useStore((s) => s.unit);
  const evening = useStore((s) => s.evening);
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
    bakedMix.value = evening ? 1 : 0;
    data.setEvening(evening);
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [data, evening, mode, unitId, gl, invalidate]);

  // Reflections indoors come from the room itself, captured once per light set.
  useEffect(() => {
    if (!data || mode !== "walk" || !unitId) return;
    let target: WebGLRenderTarget | null = null;
    const timer = setTimeout(() => {
      const unit = UNITS.find((u) => u.id === unitId)!;
      const plan = PLANS[unit.plan];
      const living = plan.rooms.find((r) => r.id === "living")!;
      const [x, z] = toWorld(unit.place, (living.x0 + living.x1) / 2, (living.z0 + living.z1) / 2);
      const cube = new WebGLCubeRenderTarget(128, { type: HalfFloatType });
      const cam = new CubeCamera(0.1, 700, cube);
      cam.position.set(x, floorY(floor) + 1.5, z);
      cam.updateMatrixWorld();
      cam.update(gl, scene);
      const pmrem = new PMREMGenerator(gl);
      target = pmrem.fromCubemap(cube.texture);
      pmrem.dispose();
      cube.dispose();
      for (const m of data.meshes) m.material.envMap = target.texture;
      invalidate();
    }, 500);
    return () => {
      clearTimeout(timer);
      for (const m of data.meshes) m.material.envMap = null;
      target?.dispose();
    };
  }, [data, mode, unitId, floor, evening, gl, scene, invalidate]);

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
  useEffect(() => { skin.lantern.emissiveIntensity = evening ? 0.8 : 0.12; invalidate(); }, [skin, evening, invalidate]);
  const mats = useMemo(() => ({
    unseen: new MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: FrontSide }),
    cap: new MeshStandardMaterial({ color: "#cfc9be", roughness: 0.9, envMapIntensity: 0.3 }),
    lobby: new MeshStandardMaterial({ color: "#b9b2a5", roughness: 0.6, envMapIntensity: 0.4 }),
    shaft: new MeshStandardMaterial({ color: "#b9b2a6", roughness: 0.9, envMapIntensity: 0.3 }),
    door: new MeshStandardMaterial({ color: "#b08a5a", roughness: 0.3, metalness: 0.8 }),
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
      {mode === "floor" && (
        <>
          <mesh geometry={extras.core.floor} material={mats.lobby} receiveShadow />
          <mesh geometry={extras.core.shaft} material={mats.shaft} receiveShadow castShadow />
          <mesh geometry={extras.core.cap} material={mats.cap} />
          <mesh geometry={extras.core.door} material={mats.door} />
        </>
      )}
    </group>
  );
}
/** True once the chosen storey can be shown, so the tower never opens onto nothing. */
export const flatReady = (floor: number) => loadFlat(planOfFloor(floor));
