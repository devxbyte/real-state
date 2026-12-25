"use client";
import { useEffect } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { ACESFilmicToneMapping, PCFShadowMap } from "three";
import { useStore } from "@/lib/store";
import { Atmosphere } from "./World";
import { OpenFloor } from "./Flats";
import { Rig } from "./Rig";
import { Warm } from "./Warm";

function Ready() {
  const { gl, invalidate } = useThree();
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    const id = requestAnimationFrame(() => { useStore.getState().set({ ready: true }); invalidate(); });
    const lost = (e: Event) => { e.preventDefault(); useStore.getState().set({ webgl: false, mode: "tower" }); };
    gl.domElement.addEventListener("webglcontextlost", lost);
    return () => { cancelAnimationFrame(id); gl.domElement.removeEventListener("webglcontextlost", lost); };
  }, [gl, invalidate]);
  return null;
}

export default function SceneCanvas() {
  return (
    <Canvas
      frameloop="demand"
      dpr={1}
      shadows={{ type: PCFShadowMap }}
      camera={{ fov: 34, near: 2, far: 1000, position: [0, 50, 100] }}
      gl={{ antialias: true, powerPreference: "high-performance", toneMapping: ACESFilmicToneMapping }}
      style={{ position: "absolute", inset: 0 }}
    >
      <Atmosphere />
      <OpenFloor />
      <Rig />
      <Ready />
      <Warm />
    </Canvas>
  );
}
