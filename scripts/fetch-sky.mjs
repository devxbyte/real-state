/** Downloads the CC0 panoramas from Poly Haven used behind the tower and outside the windows. */
import { access, mkdir, writeFile } from "node:fs/promises";
await mkdir(".work/raw/sky", { recursive: true });
const get = async (url, file) => {
  try { await access(file); return; } catch {}
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const b = Buffer.from(await r.arrayBuffer());
  await writeFile(file, b);
  console.log(file, (b.length / 1e6).toFixed(1), "MB");
};
const cdn = "https://dl.polyhaven.org/file/ph-assets/HDRIs";
await Promise.all([
  get(`${cdn}/extra/Tonemapped%20JPG/bell_park_dawn.jpg`, ".work/raw/sky/dawn.jpg"),
  get(`${cdn}/hdr/1k/bell_park_dawn_1k.hdr`, ".work/raw/sky/dawn.hdr"),
  get(`${cdn}/extra/Tonemapped%20JPG/qwantani.jpg`, ".work/raw/sky/day.jpg"),
  get(`${cdn}/extra/Tonemapped%20JPG/qwantani_sunset.jpg`, ".work/raw/sky/eve.jpg"),
]);
