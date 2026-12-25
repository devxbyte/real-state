import { Color, DoubleSide, FrontSide, MeshStandardMaterial, NoColorSpace, RepeatWrapping, ShaderChunk, SRGBColorSpace, Texture, CanvasTexture, NearestFilter, Vector2, type WebGLProgramParametersWithUniforms } from "three";
import looks from "./model-looks.json";
import { PALETTE, PALETTE_SIDE } from "@/geometry/palette";

/** Decodes a picture off the main thread, so opening a flat never freezes the page. */
export async function loadBitmap(t: Texture, url: string, flip: boolean) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  t.flipY = false;
  t.image = await createImageBitmap(await res.blob(), { imageOrientation: flip ? "flipY" : "none", premultiplyAlpha: "none", colorSpaceConversion: "none" });
  t.needsUpdate = true;
  return t;
}
/** Swatches for the small painted objects. */
let swatches: Texture | null = null;
function palette() {
  if (swatches) return swatches;
  const c = document.createElement("canvas");
  c.width = c.height = PALETTE_SIDE;
  const g = c.getContext("2d")!;
  PALETTE.forEach((hex, i) => { g.fillStyle = hex; g.fillRect(i % PALETTE_SIDE, Math.floor(i / PALETTE_SIDE), 1, 1); });
  swatches = new CanvasTexture(c);
  swatches.flipY = false;
  swatches.colorSpace = SRGBColorSpace;
  swatches.minFilter = swatches.magFilter = NearestFilter;
  swatches.generateMipmaps = false;
  return swatches;
}
const cache = new Map<string, Texture>();
/** Every texture load bumps this so the on-demand renderer knows to redraw. */
export const onTexture = { current: () => {} };
export function tex(name: string, srgb = true, repeat = 1, repeatY = repeat, flip = true) {
  const key = `${name}|${srgb}|${repeat}|${repeatY}|${flip}`;
  let t = cache.get(key);
  if (!t) {
    t = new Texture();
    loadBitmap(t, `/tex/${name}.webp?v=3`, flip).then(() => onTexture.current(), () => {});
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(repeat, repeatY);
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    t.anisotropy = 4;
    cache.set(key, t);
  }
  return t;
}

/* Interior surfaces ignore scene ambient and environment diffuse: their indirect
   light is baked, as a lightmap on the shell and per vertex on furniture. */
const MAPS = ShaderChunk.lights_fragment_maps.replace("irradiance += getIBLIrradiance( geometryNormal );", "");
if (MAPS === ShaderChunk.lights_fragment_maps) console.warn("three.js light chunk changed: interior light will be too bright");

export const bakedMix = { value: 0 }; // 0 = day, 1 = evening
/** 0 shows the flat as a plain white model, 1 in its real colours. */
export const reveal = { value: 1 };
const COLOUR = "#include <color_fragment>\ndiffuseColor.rgb = mix( vec3( 0.78 ), diffuseColor.rgb, reveal );";
export function bakedVertexLight(m: MeshStandardMaterial, scale: [number, number]) {
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    s.uniforms.giMix = bakedMix;
    s.uniforms.reveal = reveal;
    s.uniforms.giScale = { value: new Vector2(...scale) };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 giDay; attribute vec4 giEve; uniform float giMix; uniform vec2 giScale; varying vec3 vGi;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGi = mix( giDay.rgb * giDay.rgb * giScale.x, giEve.rgb * giEve.rgb * giScale.y, giMix );");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGi; uniform float reveal;")
      .replace("#include <color_fragment>", COLOUR)
      .replace("#include <lights_fragment_maps>", `irradiance = vGi;\n${MAPS}\nradiance *= min( 1.0, dot( vGi, vec3( 0.33 ) ) * 0.35 + 0.06 );`);
  };
  m.customProgramCacheKey = () => "baked-vertex";
}
export function bakedLightmap(m: MeshStandardMaterial) {
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    s.uniforms.reveal = reveal;
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float reveal;").replace("#include <color_fragment>", COLOUR).replace("#include <lights_fragment_maps>", `irradiance = vec3( 0.0 );\n${MAPS}\nradiance *= min( 1.0, dot( irradiance, vec3( 0.33 ) ) * 0.35 + 0.06 );`);
  };
  m.customProgramCacheKey = () => "baked-lightmap";
}

interface Spec { color?: string; rough?: number; metal?: number; map?: [string, number, number?]; nor?: [string, number, number?]; roughMap?: [string, number]; bump?: [string, number, number]; emissive?: string; ei?: number; opacity?: number; double?: boolean; env?: number; cut?: boolean }
const cloth = (color: string): Spec => ({ color, map: ["linen_d", 1.6], nor: ["linen_n", 1.6, 0.8], rough: 0.95, env: 0.25 });
const SPECS: Record<string, Spec> = {
  trim: { color: "#f1eee8", rough: 0.55, env: 0.4 },
  wall: { color: "#ebe6dd", rough: 0.9, env: 0.25 },
  ceiling: { color: "#f3f2ee", rough: 0.95, env: 0.2 },
  ceilingboard: { color: "#f3f2ee", rough: 0.95, env: 0.2 },
  paint: { rough: 0.45, env: 0.5 },
  cove: { color: "#ffe2b8", emissive: "#ffc98a", ei: 2 },
  marble: { map: ["marble", 1 / 2.4], rough: 0.16, env: 0.9 },
  "marble-slab": { map: ["marble-slab", 0.6], rough: 0.14, env: 0.9 },
    bathfloor: { color: "#b9bdbd", map: ["marble-slab", 0.8], rough: 0.35 },
  bathtile: { map: ["tile", 1 / 0.6], rough: 0.22, env: 0.7 },
  parquet: { map: ["parquet_d", 0.4], nor: ["parquet_n", 0.4, 0.8], roughMap: ["parquet_r", 0.4], rough: 0.8, env: 0.7 },
  "fabric-linen": { color: "#f3ece0", map: ["boucle_d", 1.5], nor: ["boucle_n", 1.5, 1.1], rough: 1, env: 0.15 },
  "fabric-indigo": cloth("#5e8577"),
  "fabric-marigold": cloth("#c9637c"),
  print: { map: ["print", 2.6], rough: 0.92, env: 0.3 },
  sheet: { color: "#fbf9f5", map: ["linen_d", 1.2], nor: ["linen_n", 1.2, 0.35], rough: 0.95, env: 0.2 },
  walnut: { map: ["walnut_d", 0.9], color: "#ffd9bd", rough: 0.5, env: 0.6 },
  oak: { map: ["oak_d", 0.8], color: "#fff4e6", rough: 0.55, env: 0.6 },
  lacquer: { color: "#d8d1c4", rough: 0.38, env: 0.6 },
  "lacquer-deep": { color: "#8d8b74", rough: 0.36, env: 0.7 },
  stone: { color: "#8f8f8b", map: ["marble-slab", 1.2], rough: 0.3 },
  rug: { color: "#efe7d8", map: ["boucle_d", 1.1], nor: ["boucle_n", 1.1, 1.6], rough: 1, env: 0.05 },
  curtain: { color: "#efe9dd", map: ["linen_d", 1.4], rough: 1, double: true, env: 0.1 },
  leaf: { color: "#4f7a37", rough: 0.6, double: true, env: 0.4 },
  ceramic: { color: "#f2f1ee", rough: 0.14, env: 0.9 },
  black: { color: "#191a1d", rough: 0.4, env: 0.6 },
  steel: { color: "#b9bcbf", rough: 0.32, metal: 0.9 },
  brass: { color: "#c69a58", rough: 0.28, metal: 1 },
  mirror: { color: "#eef2f4", rough: 0.03, metal: 1, env: 1.35 },
  screen: { color: "#07080b", rough: 0.1, env: 1, emissive: "#ffffff", ei: 0.9 },
  showerglass: { color: "#cfe3e4", rough: 0.05, opacity: 0.16, double: true },
  glow: { color: "#ffe2b8", emissive: "#ffcf93", ei: 1.6 },
  shade: { color: "#f3e7d0", emissive: "#ffc27a", ei: 1.1, rough: 1 },
  art1: { map: ["art1", 1], rough: 0.8, env: 0.2 },
  art2: { map: ["art2", 1], rough: 0.8, env: 0.2 },
  art3: { map: ["art3", 1], rough: 0.8, env: 0.2 },
};
/** Fittings that light up in the evening. */
export const LAMPS = new Set(["glow", "shade", "cove", "screen"]);

export function makeMaterial(name: string): MeshStandardMaterial {
  const model = (looks as Record<string, { map: boolean; arm: boolean; nor: boolean; alpha: boolean; color: number[]; rough: number; metal: number }>)[name];
  if (model) {
    const m = new MeshStandardMaterial({ roughness: model.rough, metalness: model.arm ? model.metal : 0, envMapIntensity: 0.6 });
    m.color.setRGB(model.color[0], model.color[1], model.color[2]);
    // Model UVs follow glTF, with v pointing down.
    const plain = (suffix: string, srgb: boolean) => tex(`${name}_${suffix}`, srgb, 1, 1, false);
    if (model.map) m.map = plain("d", true);
    if (model.arm) m.roughnessMap = m.metalnessMap = plain("r", false);
    if (model.nor) m.normalMap = plain("n", false);
    if (model.alpha) { m.alphaTest = 0.4; m.side = DoubleSide; }
    return m;
  }
  const s = SPECS[name];
  if (!s) throw new Error(`No material: ${name}`);
  const m = new MeshStandardMaterial({ color: new Color(s.color ?? "#ffffff"), roughness: s.rough ?? 0.7, metalness: s.metal ?? 0, side: s.double ? DoubleSide : FrontSide });
  m.name = name;
  m.envMapIntensity = s.env ?? 0.8;
  if (s.map) m.map = tex(s.map[0], true, s.map[1], s.map[2]);
  if (s.nor) { m.normalMap = tex(s.nor[0], false, s.nor[1]); m.normalScale.setScalar(s.nor[2] ?? 1); }
  if (s.roughMap) m.roughnessMap = tex(s.roughMap[0], false, s.roughMap[1]);
  if (s.bump) { m.bumpMap = tex(s.bump[0], false, s.bump[1]); m.bumpScale = s.bump[2]; }
  if (s.emissive) { m.emissive.set(s.emissive); m.emissiveIntensity = s.ei ?? 1; }
  if (name === "paint") m.map = palette();
  if (name === "screen") m.emissiveMap = tex("tvshow");
  if (s.opacity) { m.transparent = true; m.opacity = s.opacity; m.depthWrite = false; }
  return m;
}
