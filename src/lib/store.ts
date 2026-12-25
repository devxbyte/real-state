import { create } from "zustand";
import type { Unit } from "@/data/tower";

export type Mode = "tower" | "floor" | "walk";

/** Length of the zoom from the whole tower to one storey. */
export const DIVE_MS = 1150;

interface State {
  mode: Mode;
  floor: number;
  hover: number | null;
  unit: string | null;
  units: Unit[];
  /** Storey the photograph is zooming into. */
  dive: number | null;
  /** The hero shows the drone lap in place of the photograph. */
  drone: boolean;
  /** Baked light set used indoors. */
  evening: boolean;
  /** The light set on screen. It follows `evening` once everything for it has loaded, so room and city change together. */
  lit: boolean;
  room: string | null;
  loading: boolean;
  ready: boolean;
  webgl: boolean;
  enquiryUnit: string;
  set: (s: Partial<State>) => void;
  openFloor: (floor: number, unit?: string) => void;
  walk: (unit: string) => void;
  close: () => void;
}

export const useStore = create<State>((set, get) => ({
  mode: "tower",
  floor: 12,
  hover: null,
  unit: null,
  units: [],
  dive: null,
  drone: false,
  evening: true,
  lit: true,
  room: null,
  loading: false,
  ready: false,
  webgl: true,
  enquiryUnit: "",
  set,
  openFloor: (floor, unit) => {
    const onFloor = get().units.filter((u) => u.floor === floor);
    const pick = unit ?? (onFloor.find((u) => u.status === "available") ?? onFloor[0])?.id ?? null;
    const next = { floor, unit: pick, hover: null, room: null };
    if (get().mode !== "tower" || matchMedia("(prefers-reduced-motion: reduce)").matches) { set({ ...next, mode: "floor", dive: floor }); return; }
    // Zoom into the photograph first; the furnished storey takes over at the end of it.
    set({ ...next, dive: floor });
    window.scrollTo({ top: 0, behavior: "instant" });
    setTimeout(() => { if (get().dive === floor && get().mode === "tower") set({ mode: "floor" }); }, DIVE_MS);
  },
  walk: (unit) => {
    const u = get().units.find((x) => x.id === unit);
    if (u) set({ mode: "walk", unit, floor: u.floor, room: null });
  },
  close: () => set((s) => (s.mode === "walk" ? { mode: "floor", room: null } : { mode: "tower", dive: null, hover: null, room: null })),
}));

/** Per-frame values, kept out of React. */
export const pose = { x: 0, z: 0, heading: 0, listeners: new Set<() => void>() };
/** Walk requests from the UI, in plan coordinates. With `room` set, the walk ends at the best view of the room there. */
export const walkTo: { current: ((x: number, z: number, room?: boolean) => void) | null } = { current: null };
export const held = new Set<string>();
