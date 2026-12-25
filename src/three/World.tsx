"use client";
import { useEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import {
  BackSide, CanvasTexture, Color, DirectionalLight, HemisphereLight, LinearFilter, Mesh, NoColorSpace, PMREMGenerator, PlaneGeometry, RepeatWrapping, Scene,
  ShaderMaterial, SphereGeometry, Texture, type WebGLRenderTarget,
} from "three";
import { floorY, UNITS } from "@/data/tower";
import { useStore } from "@/lib/store";
import { loadBitmap } from "./materials";
import { SUN_DIR, SUN_E } from "./bake-constants";

const TOP = (38 * Math.PI) / 180, BOTTOM = (-58 * Math.PI) / 180; // what public/skyline/city-*.webp covers

/** Wraps the city around the viewer. */
function viewMaterial(linear: boolean) {
  return new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { map: { value: null }, dim: { value: 1 }, deep: { value: new Color(0.045, 0.055, 0.085) } },
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z = gl_Position.w * .99999; }",
    fragmentShader: `
      varying vec3 vP; uniform sampler2D map; uniform float dim; uniform vec3 deep;
      void main(){
        vec3 d = normalize(vP);
        vec2 uv = vec2(fract(atan(d.x, d.z) / 6.2831853), clamp((${TOP.toFixed(5)} - asin(d.y)) / ${(TOP - BOTTOM).toFixed(5)}, .001, .999));
        // The picture stops 58 degrees down; sink into shade before its edge.
        vec3 c = mix(texture2D(map, uv).rgb, deep, 1. - smoothstep(-.98, -.72, asin(d.y))) * dim;
        gl_FragColor = vec4(${linear ? "pow(c, vec3(2.2)) * 1.5" : "c"}, 1.);
      }`,
  });
}

/** Soft pool of shade under the opened storey. */
function shadeTexture() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 160;
  const g = c.getContext("2d")!;
  g.filter = "blur(18px)";
  g.fillStyle = "#0c1a15";
  g.fillRect(40, 40, 176, 80);
  return new CanvasTexture(c);
}

const photos: Record<string, Promise<Texture>> = {};
/** The view from a low or a high floor, by night or by day. */
export const outlook = (floor: number, evening: boolean) => {
  const small = typeof innerWidth !== "undefined" && innerWidth < 900;
  const name = `${floor <= 9 ? "low" : "high"}-${evening ? "night" : "day"}${small ? "-s" : ""}`;
  return (photos[name] ??= (() => {
    const t = new Texture();
    t.colorSpace = NoColorSpace;
    t.wrapS = RepeatWrapping;
    t.minFilter = LinearFilter;
    t.generateMipmaps = false;
    return loadBitmap(t, `/skyline/city-${name}.webp?v=4`, false);
  })());
};

/** Light, reflections, and what lies beyond the glass. */
export function Atmosphere() {
  const { gl, scene, invalidate } = useThree();
  const mode = useStore((s) => s.mode);
  const evening = useStore((s) => s.lit);
  const unitId = useStore((s) => s.unit);
  const floor = useStore((s) => s.floor);
  const sunRef = useRef<DirectionalLight>(null);
  const hemi = useRef<HemisphereLight>(null);
  const view = useMemo(() => new Mesh(new SphereGeometry(600, 48, 32), viewMaterial(false)), []);
  const shade = useMemo(() => {
    const g = new PlaneGeometry(58, 38);
    g.rotateX(-Math.PI / 2);
    return { g, map: shadeTexture() };
  }, []);

  useEffect(() => {
    const y = floorY(floor);
    const place = UNITS.find((u) => u.id === unitId)?.place ?? { sx: 1, sz: 1 };
    const sun = sunRef.current!;
    gl.toneMappingExposure = evening ? 1.2 : 1.12;
    scene.background = new Color(evening ? "#12162a" : "#dfe6ee");
    hemi.current!.color.set(evening ? "#9a93a0" : "#f1f4fb");
    hemi.current!.groundColor.set(evening ? "#5d4a3c" : "#c9c1b6");
    hemi.current!.intensity = evening ? 0.62 : 1.7;
    // Seen from above, the streets stay quiet behind the plan.
    (view.material as ShaderMaterial).uniforms.dim.value = mode === "walk" ? 1 : evening ? 0.42 : 0.8;
    if (evening) (view.material as ShaderMaterial).uniforms.deep.value.setRGB(0.045, 0.055, 0.085);
    else (view.material as ShaderMaterial).uniforms.deep.value.setRGB(0.36, 0.4, 0.42);
    sun.color.set("#fff0d4");
    // At night there is no sun to shade, so its shadow lookups are dropped altogether.
    sun.visible = !evening;
    sun.intensity = SUN_E;
    sun.target.position.set(0, y + 1, 0);
    sun.position.set(SUN_DIR[0] * place.sx * 50, y + 1 + SUN_DIR[1] * 50, SUN_DIR[2] * place.sz * 50);
    sun.target.updateMatrixWorld();
    Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 15, bottom: -15, near: 10, far: 90 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.015;
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [mode, evening, unitId, floor, gl, scene, view, invalidate]);

  useEffect(() => {
    let live = true;
    let target: WebGLRenderTarget | null = null;
    outlook(floor, evening).then((t) => {
      if (!live) return;
      (view.material as ShaderMaterial).uniforms.map.value = t;
      const mat = viewMaterial(true);
      mat.uniforms.map.value = t;
      const s = new Scene();
      s.add(new Mesh(new SphereGeometry(50, 32, 24), mat));
      const gen = new PMREMGenerator(gl);
      target = gen.fromScene(s, 0.02);
      gen.dispose();
      scene.environment = target.texture;
      scene.environmentIntensity = 0.6;
      invalidate();
    }, () => {});
    return () => { live = false; target?.dispose(); };
  }, [evening, floor <= 9, gl, scene, view, invalidate]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <primitive object={view} visible={mode !== "tower"} frustumCulled={false} position={[0, floorY(floor) + 1.5, 0]} />
      <hemisphereLight ref={hemi} />
      <directionalLight ref={sunRef} castShadow shadow-mapSize={[1536, 1536]} />
      <mesh geometry={shade.g} position={[0, floorY(floor) - 1.1, 1.2]} visible={mode === "floor"}>
        <meshBasicMaterial map={shade.map} transparent opacity={evening ? 0.75 : 0.42} depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  );
}
