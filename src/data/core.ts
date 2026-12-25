import type { PlanId } from "./plans";

/** The shared core of a storey, in tower coordinates: lobby, two lifts, one stair and the service shafts. */
export interface Lift { x0: number; z0: number; x1: number; z1: number; /** Middle of the doorway. */ door: number }
export interface Core {
  z0: number;
  z1: number;
  /** Lift doors all face the lobby, towards +z. */
  lifts: Lift[];
  stair: { x0: number; x1: number; /** Foot of the flights. */ from: number; /** Far wall behind the half landing. */ to: number; run: number };
  shafts: [x0: number, z0: number, x1: number, z1: number][];
  /** Partitions as solid rectangles. */
  walls: [x0: number, z0: number, x1: number, z1: number][];
}
export const LIFT_DOOR = 1.0;
export const STEPS = 9;

const STANDARD: Core = {
  z0: -7.8, z1: 7.8,
  lifts: [{ x0: -2.88, z0: -4.7, x1: -0.85, z1: -2.45, door: -1.86 }, { x0: 0.85, z0: -4.7, x1: 2.88, z1: -2.45, door: 1.86 }],
  stair: { x0: -2.7, x1: 2.7, from: 3.2, to: 7.7, run: 0.29 },
  shafts: [[-2.88, -7.7, -0.85, -4.82], [0.85, -7.7, 2.88, -4.82]],
  walls: [[-2.88, 2.45, -0.75, 2.57], [0.75, 2.45, 2.88, 2.57]],
};
const PENTHOUSE: Core = {
  z0: -7.8, z1: -2.12,
  lifts: [{ x0: -2.84, z0: -6.3, x1: -0.92, z1: -4.2, door: -1.88 }, { x0: -0.8, z0: -6.3, x1: 1.12, z1: -4.2, door: 0.16 }],
  stair: { x0: 1.26, x1: 2.84, from: -4.3, to: -7.7, run: 0.25 },
  shafts: [[-2.84, -7.7, 1.12, -6.42]],
  walls: [[1.12, -7.7, 1.24, -4.2]],
};
export const coreOf = (plan: PlanId) => (plan === "penthouse" ? PENTHOUSE : STANDARD);
