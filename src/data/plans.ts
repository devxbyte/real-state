/**
 * Single source of truth for every flat. The SVG naksha, the 3D shell, walk
 * collision and the light bake are all derived from this file.
 *
 * Units are metres. +x runs from the lift core to the outer facade, +z towards
 * the front of the tower. Room edges are wall centre lines.
 * Furniture faces +z at r = 0, +x at r = 90.
 */
export type PlanId = "2bhk" | "3bhk" | "penthouse";
export type RoomKind = "living" | "bed" | "bath" | "kitchen" | "passage" | "study" | "dresser" | "core";

export interface Room {
  id: string;
  name: string;
  kind: RoomKind;
  /** Rooms sharing a group have no wall between them. */
  group: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface Opening {
  kind: "door" | "open" | "window" | "slider";
  /** Axis the wall runs along. */
  axis: "x" | "z";
  /** Position of the wall on the other axis. */
  at: number;
  from: number;
  to: number;
  sill?: number;
  /** Door leaf: hinge end and the side it swings to. */
  hinge?: "from" | "to";
  swing?: 1 | -1;
  entry?: boolean;
}

export interface Item {
  k: string;
  x: number;
  z: number;
  r?: number;
  w?: number;
  d?: number;
  h?: number;
  y?: number;
  c?: string;
}

export interface Balcony {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  width: number;
  depth: number;
  rooms: Room[];
  openings: Opening[];
  items: Item[];
  balconies: Balcony[];
  /** Outer lines that carry the facade. */
  facade: { axis: "x" | "z"; at: number; out: 1 | -1 }[];
  /** Where a walkthrough starts: position and heading in degrees (0 looks to +z). */
  start: { x: number; z: number; heading: number };
}

const room = (id: string, name: string, kind: RoomKind, x0: number, z0: number, x1: number, z1: number, group = id): Room => ({
  id, name, kind, group, x0, z0, x1, z1,
});
const door = (axis: "x" | "z", at: number, from: number, to: number, hinge: "from" | "to", swing: 1 | -1, entry = false): Opening => ({
  kind: "door", axis, at, from, to, hinge, swing, entry,
});
const open = (axis: "x" | "z", at: number, from: number, to: number): Opening => ({ kind: "open", axis, at, from, to });
const win = (axis: "x" | "z", at: number, from: number, to: number, sill = 0.06): Opening => ({ kind: "window", axis, at, from, to, sill });
const slider = (axis: "x" | "z", at: number, from: number, to: number): Opening => ({ kind: "slider", axis, at, from, to });

/** Four chairs or more around a rectangular table lying along x. */
function dining(x: number, z: number, w: number, perSide: number, ends = false): Item[] {
  const out: Item[] = [{ k: "diningTable", x, z, w, d: 0.95 }];
  for (let i = 0; i < perSide; i++) {
    const cx = x - w / 2 + (w / perSide) * (i + 0.5);
    out.push({ k: "chair", x: cx, z: z - 0.68, r: 0 }, { k: "chair", x: cx, z: z + 0.68, r: 180 });
  }
  if (ends) out.push({ k: "chair", x: x - w / 2 - 0.35, z, r: 90 }, { k: "chair", x: x + w / 2 + 0.35, z, r: -90 });
  out.push({ k: "bowl", x, z, y: 0.76 }, { k: "pendant", x: x - w / 5, z }, { k: "pendant", x: x + w / 5, z });
  return out;
}

const twoBhk: Plan = {
  id: "2bhk",
  name: "2 BHK",
  tagline: "Corner flat with a front balcony",
  width: 12,
  depth: 8,
  rooms: [
    room("foyer", "Foyer", "living", 0, 0, 2.2, 2.8, "L"),
    room("living", "Living and dining", "living", 0, 2.8, 5.4, 8, "L"),
    room("kitchen", "Kitchen", "kitchen", 2.2, 0, 5.4, 2.8),
    room("bath2", "Common bath", "bath", 5.4, 0, 7.4, 2.8),
    room("bath1", "Master bath", "bath", 7.4, 0, 9.9, 2.8),
    room("dresser", "Dresser", "dresser", 9.9, 0, 12, 2.8),
    room("passage", "Passage", "passage", 5.4, 2.8, 8.7, 4),
    room("bed2", "Bedroom 2", "bed", 5.4, 4, 8.7, 8),
    room("master", "Master bedroom", "bed", 8.7, 2.8, 12, 8),
  ],
  openings: [
    door("z", 0, 0.8, 1.9, "from", 1, true),
    open("x", 2.8, 2.6, 4.5),
    open("z", 5.4, 2.86, 3.94),
    door("x", 2.8, 5.65, 6.45, "from", -1),
    door("x", 4, 5.55, 6.45, "from", 1),
    door("z", 8.7, 2.95, 3.85, "from", 1),
    door("x", 2.8, 8.85, 9.65, "to", -1),
    open("x", 2.8, 10.3, 11.6),
    slider("x", 8, 0.9, 4.6),
    win("x", 8, 6, 8.1),
    win("x", 8, 9.5, 11.4),
    win("z", 12, 4.4, 7.3),
    win("z", 12, 0.9, 2, 1.1),
  ],
  items: [
    { k: "console", x: 1.25, z: 0.26, w: 1.2 },
    { k: "mirror", x: 1.25, z: 0.08, w: 0.8, h: 1.1, y: 1.65 },
    ...dining(1.75, 4.36, 1.5, 2),
    { k: "rug", x: 2.35, z: 6.7, w: 2.5, d: 2.3 },
    { k: "sofa", x: 0.62, z: 6.7, r: 90, w: 2.15, c: "linen" },
    { k: "coffeeRound", x: 2.1, z: 6.7 },
    { k: "sideboard", x: 5.08, z: 5.9, r: -90 },
    { k: "tv", x: 5.32, z: 5.9, r: -90, w: 1.45, y: 1.35 },
    { k: "plant", x: 5, z: 7.55 },
    { k: "art", x: 0.13, z: 6.7, r: 90, w: 1.5, h: 0.95, y: 1.65, c: "art1" },
    { k: "fridge", x: 2.66, z: 0.42 },
    { k: "counter", x: 4.2, z: 0.36, w: 2.25 },
    { k: "counterBase", x: 5.04, z: 1.7, r: -90, w: 1.9 },
    { k: "bed", x: 6.52, z: 6.35, r: 90, w: 1.6, c: "marigold" },
    { k: "nightstand", x: 5.72, z: 5.2, r: 90 },
    { k: "nightstand", x: 5.72, z: 7.5, r: 90 },
    { k: "wardrobe", x: 7.65, z: 4.36, w: 1.95 },
    { k: "art", x: 8.62, z: 6.35, r: -90, w: 1, h: 1.3, y: 1.55, c: "art2" },
    { k: "bed", x: 9.84, z: 6, r: 90, w: 1.8, c: "indigo" },
    { k: "nightstand", x: 9.02, z: 4.78, r: 90 },
    { k: "nightstand", x: 9.02, z: 7.24, r: 90 },
    { k: "lounge", x: 11.38, z: 7.38, r: -145 },
    { k: "plantSmall", x: 9.02, z: 7.24, y: 0.5 },
    { k: "wardrobe", x: 10.95, z: 0.4, w: 1.9 },
    { k: "vanity", x: 8.1, z: 0.32, w: 1.2 },
    { k: "wc", x: 7.8, z: 2.0, r: 90 },
    { k: "shower", x: 9.3, z: 0.62, w: 1.05, d: 1.05 },
    { k: "vanity", x: 6.02, z: 0.32, w: 1 },
    { k: "wc", x: 7, z: 2.05, r: -90 },
    { k: "shower", x: 6.85, z: 0.58, w: 0.95, d: 0.95 },
    { k: "outdoorSet", x: 3.2, z: 8.85, r: 90 },
    { k: "planter", x: 1.1, z: 9.25, w: 1.2 },
    // Fittings and small things.
    { k: "fan", x: 2.35, z: 6.5 },
    { k: "fan", x: 7.1, z: 6.2 },
    { k: "fan", x: 10.4, z: 5.6 },
    { k: "ac", x: 0.11, z: 4.4, r: 90 },
    { k: "ac", x: 5.46, z: 6.35, r: 90 },
    { k: "ac", x: 8.76, z: 6, r: 90 },
    { k: "shoeRack", x: 0.27, z: 0.44, r: 90, w: 0.66 },
    { k: "pooja", x: 1.95, z: 1.95, r: -90, w: 0.76 },
    { k: "diya", x: 1.95, z: 2.16, r: -90, y: 0.655 },
    { k: "elephant", x: 1.97, z: 1.95, r: -90, y: 0.725 },
    { k: "potBrass", x: 5.05, z: 3.25, r: -90 },
    { k: "clock", x: 4.95, z: 2.87, y: 1.95 },
    { k: "frames", x: 7.62, z: 3.93, r: 180, y: 1.55 },
    { k: "tray", x: 2.02, z: 6.62, r: 20, y: 0.485 },
    { k: "books", x: 2.4, z: 6.85, y: 0.485 },
    { k: "remote", x: 2.08, z: 7.02, r: 30, y: 0.485 },
    { k: "vaseTall", x: 5.08, z: 6.75, r: -90, y: 0.68 },
    { k: "photo", x: 5.1, z: 5.05, y: 0.68 },
    { k: "dressing", x: 10.2, z: 1.75, r: 90, w: 0.9 },
    { k: "alarm", x: 9.02, z: 4.9, r: 90, y: 0.5 },
    { k: "basket", x: 11.65, z: 3.2 },
    { k: "towels", x: 9.83, z: 2.1, r: -90 },
    { k: "towels", x: 5.47, z: 1.45, r: 90 },
    { k: "geyser", x: 7.68, z: 1.1, r: 90 },
    { k: "geyser", x: 7.14, z: 1.5, r: -90 },
    { k: "bathMat", x: 8.1, z: 0.95 },
    { k: "bathMat", x: 6.02, z: 0.95 },
    { k: "chopping", x: 5, z: 1.35, r: -90, y: 0.902 },
    { k: "tea", x: 5.02, z: 2.2, r: -90, y: 0.902 },
    { k: "plantSmall", x: 8.42, z: 7.6 },
    { k: "stringLights", x: 2.8, z: 9.45, w: 4.4 },
    { k: "plant", x: 4.75, z: 9.2 },
  ],
  balconies: [{ x0: 0.4, z0: 8, x1: 5.2, z1: 9.7 }],
  facade: [
    { axis: "x", at: 8, out: 1 },
    { axis: "z", at: 12, out: 1 },
  ],
  start: { x: 1.0, z: 2.4, heading: 28 },
};

const threeBhk: Plan = {
  id: "3bhk",
  name: "3 BHK and study",
  tagline: "Half a floor, open on three sides",
  width: 12,
  depth: 16,
  rooms: [
    room("living", "Living room", "living", 0, 9.4, 7.2, 16, "L"),
    room("foyer", "Foyer", "living", 0, 6.4, 2.6, 9.4, "L"),
    room("dining", "Dining", "living", 2.6, 6.4, 7.2, 9.4, "L"),
    room("kitchen", "Kitchen", "kitchen", 0, 2.4, 3.8, 6.4),
    room("utility", "Utility", "kitchen", 0, 0, 3.8, 2.4),
    room("study", "Study", "study", 3.8, 0, 7.2, 4),
    room("hall", "Passage", "passage", 3.8, 4, 4.9, 6.4),
    room("bath2", "Common bath", "bath", 4.9, 4, 7.2, 6.4),
    room("passage", "Bedroom passage", "passage", 7.2, 4.6, 8.4, 10.6),
    room("bed2", "Bedroom 2", "bed", 7.2, 0, 12, 4.6),
    room("bed3", "Bedroom 3", "bed", 8.4, 4.6, 12, 8),
    room("bath1", "Master bath", "bath", 8.4, 8, 12, 10.6),
    room("master", "Master bedroom", "bed", 7.2, 10.6, 12, 16),
  ],
  openings: [
    door("z", 0, 7.4, 8.5, "from", 1, true),
    open("x", 6.4, 2.7, 3.7),
    open("x", 6.4, 3.86, 4.84),
    door("x", 2.4, 2.75, 3.55, "to", -1),
    door("x", 4, 3.9, 4.8, "to", -1),
    open("z", 7.2, 7, 8.6),
    door("z", 7.2, 5, 5.8, "from", -1),
    door("x", 4.6, 7.35, 8.25, "from", -1),
    door("z", 8.4, 4.8, 5.7, "from", 1),
    door("x", 10.6, 7.35, 8.25, "from", 1),
    door("x", 10.6, 8.7, 9.5, "from", -1),
    slider("x", 16, 0.8, 6.4),
    win("x", 16, 8.3, 11.2),
    win("z", 12, 11.6, 14.8),
    win("z", 12, 8.8, 9.8, 1.2),
    win("z", 12, 5.3, 7.4),
    win("z", 12, 1, 3.6),
    win("x", 0, 8.4, 10.9),
    win("x", 0, 4.4, 6.6),
    win("x", 0, 1, 2.8, 1.1),
  ],
  items: [
    { k: "console", x: 1.3, z: 6.7, w: 1.4 },
    { k: "mirror", x: 1.3, z: 6.49, w: 0.9, h: 1.2, y: 1.65 },
    ...dining(4.7, 8, 2.3, 3),
    { k: "rug", x: 3.2, z: 12.9, w: 3.6, d: 3 },
    { k: "sofa", x: 0.66, z: 12.9, r: 90, w: 3, c: "linen" },
    { k: "sofa", x: 3, z: 10.75, r: 0, w: 2.1, c: "indigo" },
    { k: "coffeeRect", x: 2.75, z: 12.95 },
    { k: "tub", x: 3.7, z: 14.95, r: -150 },
    { k: "sideboard", x: 6.88, z: 12.8, r: -90 },
    { k: "tv", x: 7.12, z: 12.8, r: -90, w: 1.75, y: 1.4 },
    { k: "art", x: 0.13, z: 12.9, r: 90, w: 1.9, h: 1.1, y: 1.7, c: "art1" },
    { k: "plant", x: 0.6, z: 15.4 },
    { k: "plant", x: 6.7, z: 15.35 },
    { k: "side", x: 0.55, z: 14.75, r: 90 },
    { k: "vase", x: 0.55, z: 14.75, y: 0.62 },
    { k: "fridge", x: 0.52, z: 5.75, r: 90 },
    { k: "counter", x: 0.36, z: 4, r: 90, w: 2.5 },
    { k: "counterBase", x: 1.5, z: 2.78, w: 1.65 },
    { k: "counterBase", x: 1.2, z: 0.46, w: 1.9 },
    { k: "desk", x: 5.6, z: 0.62, r: 180, w: 1.7 },
    { k: "deskLamp", x: 6.2, z: 0.45, y: 0.75, r: -150 },
    { k: "chair", x: 5.5, z: 1.25, r: 180 },
    { k: "shelf", x: 6.98, z: 2.4, r: -90, w: 1.8 },
    { k: "lounge", x: 4.6, z: 2.4, r: 60 },
    { k: "bed", x: 10.8, z: 2.35, r: -90, w: 1.7, c: "marigold" },
    { k: "nightstand", x: 11.62, z: 1.1, r: -90 },
    { k: "nightstand", x: 11.62, z: 3.6, r: -90 },
    { k: "wardrobe", x: 7.62, z: 1.7, r: 90, w: 2.4 },
    { k: "art", x: 10.2, z: 4.52, r: 180, w: 1.1, h: 0.8, y: 1.6, c: "art3" },
    { k: "bed", x: 10.9, z: 6.5, r: -90, w: 1.5, c: "linen" },
    { k: "nightstand", x: 11.62, z: 5.4, r: -90 },
    { k: "wardrobe", x: 9.3, z: 7.62, r: 180, w: 1.5 },
    { k: "bed", x: 8.4, z: 13.5, r: 90, w: 1.9, c: "indigo" },
    { k: "nightstand", x: 7.52, z: 12.2, r: 90 },
    { k: "nightstand", x: 7.52, z: 14.8, r: 90 },
    { k: "wardrobe", x: 10.75, z: 10.98, w: 2.2 },
    { k: "lounge", x: 11.2, z: 15.1, r: -135 },
    { k: "rug", x: 9.6, z: 13.5, w: 2.4, d: 3 },
    { k: "plantSmall", x: 7.52, z: 14.8, y: 0.5 },
    { k: "vanity", x: 10.3, z: 8.35, w: 1.5 },
    { k: "wc", x: 8.85, z: 8.75, r: 90 },
    { k: "bathtub", x: 11.5, z: 9.85, r: 90, w: 1.4 },
    { k: "vanity", x: 5.7, z: 4.32, w: 1.2 },
    { k: "wc", x: 5.3, z: 5.9, r: 90 },
    { k: "shower", x: 6.6, z: 4.62, w: 1, d: 1 },
    { k: "outdoorSet", x: 4.6, z: 16.9, r: 90 },
    { k: "planter", x: 1.4, z: 17.25, w: 1.6 },
    // Fittings and small things.
    { k: "fan", x: 3.3, z: 12.9 },
    { k: "fan", x: 5.5, z: 2.2 },
    { k: "fan", x: 9.7, z: 2.4 },
    { k: "fan", x: 10.2, z: 6.2 },
    { k: "fan", x: 9.7, z: 13.4 },
    { k: "ac", x: 0.11, z: 11, r: 90 },
    { k: "ac", x: 10.2, z: 4.54, r: 180 },
    { k: "ac", x: 11, z: 7.94, r: 180 },
    { k: "ac", x: 7.26, z: 13.5, r: 90 },
    { k: "ac", x: 3.86, z: 1.9, r: 90 },
    { k: "shoeRack", x: 0.27, z: 6.98, r: 90, w: 0.7 },
    { k: "pooja", x: 5.9, z: 6.65, w: 0.9 },
    { k: "diya", x: 6.12, z: 6.67, y: 0.655 },
    { k: "elephant", x: 5.9, z: 6.62, y: 0.725 },
    { k: "potBrass", x: 6.7, z: 9.1 },
    { k: "clock", x: 3.73, z: 5.2, r: -90, y: 1.95 },
    { k: "frames", x: 8.33, z: 7.7, r: -90, y: 1.55 },
    { k: "tray", x: 2.75, z: 12.7, r: 90, y: 0.385 },
    { k: "books", x: 2.75, z: 13.25, y: 0.385 },
    { k: "floorLamp", x: 0.5, z: 10.9 },
    { k: "vaseTall", x: 6.88, z: 13.85, r: -90, y: 0.68 },
    { k: "photo", x: 6.9, z: 11.8, y: 0.68 },
    { k: "chess", x: 4.7, z: 12.6, y: 0.44 },
    { k: "ottoman", x: 4.7, z: 12.6 },
    { k: "bench", x: 9.85, z: 13.5, r: 90, w: 1.4 },
    { k: "alarm", x: 7.5, z: 12.35, r: 90, y: 0.5 },
    { k: "washer", x: 2.6, z: 0.42 },
    { k: "basket", x: 3.35, z: 0.45 },
    { k: "dressing", x: 7.62, z: 3.55, r: 90, w: 0.8 },
    { k: "towels", x: 10.2, z: 10.53, r: 180 },
    { k: "towels", x: 6.45, z: 6.33, r: 180 },
    { k: "geyser", x: 8.66, z: 9.75, r: 90 },
    { k: "geyser", x: 5.16, z: 5.05, r: 90 },
    { k: "bathMat", x: 10.3, z: 9 },
    { k: "bathMat", x: 5.7, z: 4.98 },
    { k: "chopping", x: 1.2, z: 2.8, y: 0.902 },
    { k: "tea", x: 1.85, z: 2.78, y: 0.902 },
    { k: "stringLights", x: 3.7, z: 17.45, w: 6 },
    { k: "plant", x: 6.4, z: 17.1 },
    { k: "plant", x: 7.55, z: 10.2 },
  ],
  balconies: [{ x0: 0.4, z0: 16, x1: 7, z1: 17.7 }],
  facade: [
    { axis: "x", at: 16, out: 1 },
    { axis: "x", at: 0, out: -1 },
    { axis: "z", at: 12, out: 1 },
  ],
  start: { x: 1.2, z: 9, heading: 22 },
};

const penthouse: Plan = {
  id: "penthouse",
  name: "4 BHK penthouse",
  tagline: "One home to a floor, with a full-width terrace",
  width: 30,
  depth: 16,
  rooms: [
    room("living", "Great room", "living", 8, 6, 16, 16, "L"),
    room("dining", "Dining", "living", 16, 6, 22, 16, "L"),
    room("core", "Lifts and stairs", "core", 12, 0, 18, 6),
    room("kitchen", "Kitchen", "kitchen", 18, 0, 24, 6),
    room("study", "Study", "study", 9, 0, 12, 6),
    room("bath2", "Bath 2", "bath", 6.6, 0, 9, 4.8),
    room("bed2", "Bedroom 2", "bed", 0, 0, 6.6, 6.4),
    room("lobbyW", "West passage", "passage", 6.6, 4.8, 9, 6, "PW"),
    room("passageW", "West passage", "passage", 6.6, 6, 8, 10, "PW"),
    room("bath1", "Master bath", "bath", 0, 6.4, 4.2, 10),
    room("dresser", "Dresser", "dresser", 4.2, 6.4, 6.6, 10),
    room("master", "Master bedroom", "bed", 0, 10, 8, 16),
    room("passageE", "East passage", "passage", 22, 6, 23.4, 10, "PE"),
    room("lobbyE", "East passage", "passage", 23.4, 6, 25.8, 7.4, "PE"),
    room("closet", "Walk-in closet", "dresser", 23.4, 7.4, 25.8, 10),
    room("bath4", "Bath 4", "bath", 25.8, 6, 30, 8),
    room("bath3", "Bath 3", "bath", 25.8, 8, 30, 10),
    room("bed4", "Bedroom 4", "bed", 24, 0, 30, 6),
    room("bed3", "Bedroom 3", "bed", 22, 10, 30, 16),
  ],
  openings: [
    door("x", 6, 14.4, 15.6, "from", 1, true),
    open("x", 6, 18.6, 21.6),
    door("x", 6, 10.6, 11.5, "to", -1),
    open("z", 8, 7.8, 9.2),
    door("z", 6.6, 5, 5.9, "to", -1),
    door("z", 6.6, 2.6, 3.4, "from", 1),
    door("x", 10, 6.85, 7.75, "to", 1),
    open("x", 10, 4.7, 6.1),
    door("x", 10, 2.8, 3.6, "to", -1),
    open("z", 22, 7.8, 9.2),
    door("x", 10, 22.2, 23.1, "from", 1),
    door("x", 6, 24.4, 25.3, "from", -1),
    door("x", 6, 26.3, 27.1, "from", 1),
    open("x", 10, 23.9, 25.3),
    door("x", 10, 26.3, 27.1, "from", -1),
    slider("x", 16, 8.8, 14.8),
    slider("x", 16, 15.4, 21.2),
    win("x", 16, 1.2, 6.8),
    win("x", 16, 23.2, 28.8),
    win("z", 0, 11.2, 14.8),
    win("z", 0, 7.2, 9.2, 1.2),
    win("z", 0, 1.4, 5),
    win("z", 30, 11.2, 14.8),
    win("z", 30, 1.4, 4.8),
    win("z", 30, 6.6, 7.5, 1.2),
    win("z", 30, 8.5, 9.4, 1.2),
    win("x", 0, 1.4, 5.2),
    win("x", 0, 7.2, 8.4, 1.2),
    win("x", 0, 9.6, 11.4),
    win("x", 0, 18.8, 23.2, 1.05),
    win("x", 0, 25.2, 28.8),
  ],
  items: [
    { k: "console", x: 13.2, z: 6.28, w: 1.5 },
    { k: "mirror", x: 13.2, z: 6.08, w: 1, h: 1.3, y: 1.65 },
    { k: "plant", x: 16.6, z: 6.6 },
    { k: "rug", x: 11.5, z: 12.3, w: 6, d: 4.8 },
    { k: "sofa", x: 8.72, z: 12.6, r: 90, w: 3.2, c: "linen" },
    { k: "sofa", x: 11.5, z: 10, r: 0, w: 3, c: "indigo" },
    { k: "tub", x: 13.9, z: 11.8, r: -80 },
    { k: "tub", x: 13.9, z: 13.4, r: -100 },
    { k: "coffeeRect", x: 11.4, z: 12.2 },
    { k: "coffeeRound", x: 11.4, z: 13.5 },
    { k: "art", x: 8.13, z: 12.6, r: 90, w: 2.3, h: 1.3, y: 1.75, c: "art1" },
    { k: "plant", x: 8.7, z: 15.4 },
    { k: "side", x: 9.6, z: 9.75 },
    { k: "vase", x: 9.6, z: 9.75, y: 0.62 },
    { k: "rug", x: 18.9, z: 11.6, w: 4.6, d: 3.4 },
    ...dining(18.9, 11.6, 3, 4, true),
    { k: "sideboard", x: 21.66, z: 12.2, r: -90 },
    { k: "art", x: 21.9, z: 12.2, r: -90, w: 1.8, h: 1.1, y: 1.7, c: "art3" },
    { k: "plant", x: 21.4, z: 15.4 },
    { k: "island", x: 21, z: 3.7, w: 3 },
    { k: "counter", x: 21.4, z: 0.36, w: 5 },
    { k: "fridge", x: 18.5, z: 0.46 },
    { k: "stool", x: 20.2, z: 4.55, r: 180 },
    { k: "stool", x: 21, z: 4.55, r: 180 },
    { k: "stool", x: 21.8, z: 4.55, r: 180 },
    { k: "pendant", x: 20.2, z: 3.7 },
    { k: "pendant", x: 21.8, z: 3.7 },
    { k: "desk", x: 10.4, z: 0.62, r: 180, w: 1.9 },
    { k: "deskLamp", x: 11.1, z: 0.45, y: 0.75, r: -150 },
    { k: "chair", x: 10.4, z: 1.25, r: 180 },
    { k: "shelf", x: 11.78, z: 3, r: -90, w: 2.2 },
    { k: "lounge", x: 9.9, z: 3.8, r: 60 },
    { k: "bed", x: 1.2, z: 3.2, r: 90, w: 1.8, c: "marigold" },
    { k: "nightstand", x: 0.36, z: 1.95, r: 90 },
    { k: "nightstand", x: 0.36, z: 4.45, r: 90 },
    { k: "wardrobe", x: 3, z: 6.02, r: 180, w: 2.8 },
    { k: "rug", x: 2.3, z: 3.2, w: 2.4, d: 3 },
    { k: "lounge", x: 5.4, z: 1.1, r: -60 },
    { k: "bed", x: 1.25, z: 13, r: 90, w: 2, c: "indigo" },
    { k: "nightstand", x: 0.36, z: 11.65, r: 90 },
    { k: "nightstand", x: 0.36, z: 14.35, r: 90 },
    { k: "rug", x: 2.6, z: 13, w: 2.8, d: 3.4 },
    { k: "sideboard", x: 7.66, z: 13, r: -90 },
    { k: "tv", x: 7.92, z: 13, r: -90, w: 1.75, y: 1.4 },
    { k: "lounge", x: 6.6, z: 15.1, r: -140 },
    { k: "plant", x: 0.6, z: 15.4 },
    { k: "vanity", x: 2.1, z: 6.72, w: 1.9 },
    { k: "bathtub", x: 0.55, z: 8.3, r: 90, w: 1.7 },
    { k: "wc", x: 3.75, z: 8.3, r: -90 },
    { k: "wardrobe", x: 4.64, z: 8.2, r: 90, w: 3.2 },
    { k: "wardrobe", x: 6.18, z: 8.2, r: -90, w: 3.2 },
    { k: "vanity", x: 7.8, z: 0.32, w: 1.6 },
    { k: "wc", x: 8.6, z: 1.7, r: -90 },
    { k: "shower", x: 8.35, z: 4.05, w: 1.15, d: 1.3 },
    { k: "bed", x: 28.75, z: 13, r: -90, w: 1.8, c: "linen" },
    { k: "nightstand", x: 29.64, z: 11.75, r: -90 },
    { k: "nightstand", x: 29.64, z: 14.25, r: -90 },
    { k: "rug", x: 27.6, z: 13, w: 2.6, d: 3.2 },
    { k: "desk", x: 22.45, z: 13.2, r: 90, w: 1.6 },
    { k: "chair", x: 23.1, z: 13.2, r: -90 },
    { k: "wardrobe", x: 25.38, z: 8.7, r: -90, w: 2.3 },
    { k: "vanity", x: 28.2, z: 8.36, w: 1.4 },
    { k: "wc", x: 26.25, z: 8.6, r: 90 },
    { k: "shower", x: 29.35, z: 9.4, w: 1.1, d: 1 },
    { k: "vanity", x: 28.2, z: 7.66, r: 180, w: 1.4 },
    { k: "wc", x: 26.25, z: 7.4, r: 90 },
    { k: "shower", x: 29.35, z: 6.6, w: 1.1, d: 1 },
    { k: "bed", x: 28.75, z: 2.9, r: -90, w: 1.8, c: "marigold" },
    { k: "nightstand", x: 29.64, z: 1.65, r: -90 },
    { k: "nightstand", x: 29.64, z: 4.15, r: -90 },
    { k: "wardrobe", x: 24.42, z: 2.6, r: 90, w: 2.6 },
    { k: "outdoorSet", x: 11, z: 16.9, r: 90 },
    { k: "outdoorSet", x: 18.5, z: 16.9, r: 90 },
    { k: "planter", x: 14.8, z: 17.25, w: 2 },
    { k: "planter", x: 8.9, z: 17.25, w: 1.2 },
    // Fittings and small things.
    { k: "fan", x: 11.4, z: 12.3 },
    { k: "fan", x: 10.5, z: 3 },
    { k: "fan", x: 3.2, z: 3 },
    { k: "fan", x: 4, z: 13 },
    { k: "fan", x: 26, z: 13 },
    { k: "fan", x: 27, z: 3 },
    { k: "ac", x: 8.06, z: 10.6, r: 90 },
    { k: "ac", x: 21.94, z: 14.6, r: -90 },
    { k: "ac", x: 9.06, z: 2.4, r: 90 },
    { k: "ac", x: 5.3, z: 6.33, r: 180 },
    { k: "ac", x: 7.94, z: 10.9, r: -90 },
    { k: "ac", x: 22.06, z: 13.2, r: 90 },
    { k: "ac", x: 28.4, z: 5.94, r: 180 },
    { k: "shoeRack", x: 12, z: 6.27, w: 0.8 },
    { k: "pooja", x: 17.6, z: 6.28, w: 1 },
    { k: "diya", x: 17.85, z: 6.3, y: 0.655 },
    { k: "elephant", x: 17.6, z: 6.25, y: 0.725 },
    { k: "potBrass", x: 16.1, z: 6.5 },
    { k: "clock", x: 23.93, z: 3.4, r: -90, y: 1.95 },
    { k: "frames", x: 7.93, z: 6.9, r: -90, y: 1.55 },
    { k: "tray", x: 11.4, z: 11.95, r: 90, y: 0.385 },
    { k: "books", x: 11.4, z: 12.5, y: 0.385 },
    { k: "chess", x: 11.4, z: 13.5, r: 20, y: 0.485 },
    { k: "floorLamp", x: 8.5, z: 10.55 },
    { k: "floorLamp", x: 9.4, z: 4.75 },
    { k: "vaseTall", x: 21.66, z: 13.2, r: -90, y: 0.68 },
    { k: "photo", x: 21.66, z: 11.2, y: 0.68 },
    { k: "ottoman", x: 13.2, z: 14.6, r: 30 },
    { k: "bench", x: 2.6, z: 13, r: 90, w: 1.5 },
    { k: "bench", x: 2.45, z: 3.2, r: 90, w: 1.4 },
    { k: "alarm", x: 0.36, z: 11.8, r: 90, y: 0.5 },
    { k: "tea", x: 20.6, z: 3.75, y: 0.912 },
    { k: "chopping", x: 21.6, z: 3.8, r: 20, y: 0.912 },
    { k: "dressing", x: 6.3, z: 4.4, r: -90, w: 1.1 },
    { k: "vaseBrass", x: 7.66, z: 13.9, r: -90, y: 0.68 },
    { k: "towels", x: 1.7, z: 9.93, r: 180 },
    { k: "towels", x: 6.67, z: 1.7, r: 90 },
    { k: "towels", x: 27.9, z: 9.93, r: 180 },
    { k: "towels", x: 27.9, z: 6.07 },
    { k: "bathMat", x: 2.1, z: 7.35 },
    { k: "bathMat", x: 7.8, z: 0.98 },
    { k: "bathMat", x: 28.2, z: 9.02 },
    { k: "bathMat", x: 28.2, z: 7 },
    { k: "basket", x: 15.6, z: 15.5 },
    { k: "plant", x: 29.4, z: 15.4 },
    { k: "plant", x: 5.9, z: 0.6 },
    { k: "stringLights", x: 15, z: 17.45, w: 12.6 },
    { k: "plant", x: 21.3, z: 17.1 },
  ],
  balconies: [{ x0: 8.2, z0: 16, x1: 21.8, z1: 17.7 }],
  facade: [
    { axis: "x", at: 16, out: 1 },
    { axis: "x", at: 0, out: -1 },
    { axis: "z", at: 0, out: -1 },
    { axis: "z", at: 30, out: 1 },
  ],
  start: { x: 15, z: 7.2, heading: -20 },
};

export const PLANS: Record<PlanId, Plan> = { "2bhk": twoBhk, "3bhk": threeBhk, penthouse };
export const CEILING = 2.95;
export const STOREY = 3.3;

export const roomArea = (r: { x0: number; z0: number; x1: number; z1: number }) => (r.x1 - r.x0) * (r.z1 - r.z0);
const SQFT = 10.7639;
/** Net of wall thickness, which is about 6% of the centre-line area here. */
export function carpetSqft(plan: Plan) {
  const m2 = plan.rooms.filter((r) => r.kind !== "core").reduce((s, r) => s + roomArea(r), 0);
  return Math.round((m2 * 0.94 * SQFT) / 5) * 5;
}
export function balconySqft(plan: Plan) {
  return Math.round((plan.balconies.reduce((s, b) => s + roomArea(b), 0) * SQFT) / 5) * 5;
}
export function roomAt(plan: Plan, x: number, z: number): Room | undefined {
  return plan.rooms.find((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
}
