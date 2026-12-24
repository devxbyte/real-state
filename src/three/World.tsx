"use client";
import { useEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import {
  BackSide, CanvasTexture, Color, DirectionalLight, HemisphereLight, Mesh, MirroredRepeatWrapping, NoColorSpace, PMREMGenerator, PlaneGeometry, Scene,
  ShaderMaterial, SphereGeometry, TextureLoader, type Texture, type WebGLRenderTarget,
} from "three";
import { floorY, UNITS } from "@/data/tower";
import { useStore } from "@/lib/store";
import { SUN_DIR, SUN_E } from "./bake-constants";

const HORIZON = 0.6665; // where eye level sits in public/tower/view-*.webp, from the top

/** Wraps the lake photograph around the viewer, mirrored every quarter turn so it has no seam. */
function viewMaterial(linear: boolean) {
  return new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { map: { value: null } },
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z = gl_Position.w * .99999; }",
    fragmentShader: `
      varying vec3 vP; uniform sampler2D map;
      float hash(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
      void main(){
        vec3 d = normalize(vP);
        float az = atan(d.x, d.z) / 1.5707963 + .5;
        float el = asin(d.y);
        // 60 degrees of sky above the horizon. Below it only the photographed lake is used, and
        // the near water, which a hilltop photo cannot show, carries on in the same colour.
        float down = max(-el, 0.);
        float v = ${HORIZON} * (1. - min(max(el, 0.) / 1.0472, .999)) + .05 * (1. - exp(-down * 12.7));
        vec2 dx = vec2(dFdx(el) * .6, dFdx(v)), dy = vec2(dFdy(el) * .6, dFdy(v));
        vec3 c = textureGrad(map, vec2(az, 1. - v), dx, dy).rgb;
        // The photo has a spit of land at one edge; open water from beside it is used there.
        float m = 1. - abs(mod(az, 2.) - 1.);
        c = mix(c, textureGrad(map, vec2(.76 + (m - .76) * .3, 1. - v), dx, dy).rgb, smoothstep(.78, .9, m) * smoothstep(.035, .06, down));
        if (d.y < -.03) {
          vec2 w = d.xz / -d.y * 60.;
          float r = noise(w * vec2(.05, .16)) * .5 + noise(w.yx * vec2(.13, .4) + 7.) * .32 + noise(w * vec2(.9, .5)) * .18;
          c *= 1. + (r - .5) * .62 * smoothstep(.03, .16, down) - .22 * smoothstep(.1, .9, down);
        }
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
const photo = (name: string) => (photos[name] ??= new TextureLoader().loadAsync(`/tower/view-${name}.webp`).then((t) => {
  t.colorSpace = NoColorSpace;
  t.wrapS = MirroredRepeatWrapping;
  t.anisotropy = 4;
  return t;
}));

/** Light, reflections, and what lies beyond the glass. */
export function Atmosphere() {
  const { gl, scene, invalidate } = useThree();
  const mode = useStore((s) => s.mode);
  const evening = useStore((s) => s.evening);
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
    gl.toneMappingExposure = 1.12;
    scene.background = new Color(evening ? "#1d2c2a" : "#e8eeea");
    hemi.current!.color.set(evening ? "#c79a92" : "#f1f4fb");
    hemi.current!.groundColor.set(evening ? "#3b3346" : "#c9c1b6");
    hemi.current!.intensity = evening ? 0.9 : 1.7;
    sun.color.set("#fff0d4");
    sun.intensity = evening ? 0 : SUN_E;
    sun.target.position.set(0, y + 1, 0);
    sun.position.set(SUN_DIR[0] * place.sx * 50, y + 1 + SUN_DIR[1] * 50, SUN_DIR[2] * place.sz * 50);
    sun.target.updateMatrixWorld();
    Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 15, bottom: -15, near: 10, far: 90 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.015;
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [mode, evening, unitId, floor, gl, scene, invalidate]);

  useEffect(() => {
    let live = true;
    let target: WebGLRenderTarget | null = null;
    photo(evening ? "eve" : "day").then((t) => {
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
  }, [evening, gl, scene, view, invalidate]);

  return (
    <>
      <primitive object={view} visible={mode === "walk"} frustumCulled={false} position={[0, floorY(floor) + 1.5, 0]} />
      <hemisphereLight ref={hemi} />
      <directionalLight ref={sunRef} castShadow shadow-mapSize={[2048, 2048]} />
      <mesh geometry={shade.g} position={[0, floorY(floor) - 1.1, 1.2]} visible={mode === "floor"}>
        <meshBasicMaterial map={shade.map} transparent opacity={evening ? 0.75 : 0.42} depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  );
}
