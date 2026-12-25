/** Flat colours for small objects. They share one material, so any number of them costs one draw. */
export const PALETTE = [
  "#f4f3ef", "#dcd9d2", "#b9bab8", "#6f7274", "#2b2d30", "#101113", "#a8322b", "#d9822b",
  "#e3b23c", "#4f7d4a", "#23564b", "#2f5f86", "#1f2f4d", "#8a4a63", "#c98f86", "#7a5236",
  "#c7a37a", "#efe3cd", "#9fc3c9", "#5c3d2e", "#e8c9b0", "#365a3a", "#b5532f", "#d7d2e2",
] as const;
export type Paint = (typeof PALETTE)[number];
export const PALETTE_SIDE = 8;
export function paintUv(hex: string): [number, number] {
  const i = PALETTE.indexOf(hex as Paint);
  if (i < 0) throw new Error(`Colour ${hex} is not in the palette`);
  return [((i % PALETTE_SIDE) + 0.5) / PALETTE_SIDE, (Math.floor(i / PALETTE_SIDE) + 0.5) / PALETTE_SIDE];
}
