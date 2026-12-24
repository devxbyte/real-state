import { PLANS, carpetSqft, balconySqft, type PlanId } from "./plans.ts";

export const FLOORS = 22;
export const LOBBY_H = 6.4;
export const PLATE = { w: 30, d: 16 };
export type UnitStatus = "available" | "held" | "sold";

export interface Placement {
  /** Mirror signs and offset taking plan coordinates to tower coordinates. */
  sx: 1 | -1;
  sz: 1 | -1;
  ox: number;
  oz: number;
}
export interface Unit {
  id: string;
  floor: number;
  plan: PlanId;
  place: Placement;
  position: string;
  facing: string;
  carpet: number;
  balcony: number;
  price: number;
  status: UnitStatus;
}

export const planOfFloor = (floor: number): PlanId => (floor <= 8 ? "2bhk" : floor <= 19 ? "3bhk" : "penthouse");

const SLOTS: Record<PlanId, { place: Placement; position: string; facing: string }[]> = {
  "2bhk": [
    { place: { sx: -1, sz: 1, ox: -3, oz: 0 }, position: "Front left", facing: "South and west" },
    { place: { sx: 1, sz: 1, ox: 3, oz: 0 }, position: "Front right", facing: "South and east" },
    { place: { sx: 1, sz: -1, ox: 3, oz: 0 }, position: "Rear right", facing: "North and east" },
    { place: { sx: -1, sz: -1, ox: -3, oz: 0 }, position: "Rear left", facing: "North and west" },
  ],
  "3bhk": [
    { place: { sx: -1, sz: 1, ox: -3, oz: -8 }, position: "Left half", facing: "South, west and north" },
    { place: { sx: 1, sz: 1, ox: 3, oz: -8 }, position: "Right half", facing: "South, east and north" },
  ],
  penthouse: [{ place: { sx: 1, sz: 1, ox: -15, oz: -8 }, position: "Whole floor", facing: "All four sides" }],
};
const RATE: Record<PlanId, number> = { "2bhk": 8700, "3bhk": 9900, penthouse: 13600 };

/** Repeatable pseudo-random value so the seeded price list never shifts. */
const hash = (n: number) => {
  const s = Math.sin(n * 91.7 + 47.3) * 43758.5453;
  return s - Math.floor(s);
};

function seed(): Unit[] {
  const units: Unit[] = [];
  for (let floor = 1; floor <= FLOORS; floor++) {
    const plan = planOfFloor(floor);
    SLOTS[plan].forEach((slot, i) => {
      const carpet = carpetSqft(PLANS[plan]);
      const north = slot.place.sz === -1;
      const rate = RATE[plan] + floor * 60 - (north ? 300 : 0);
      const roll = hash(floor * 10 + i);
      units.push({
        id: `${floor}${String(i + 1).padStart(2, "0")}`,
        floor,
        plan,
        place: slot.place,
        position: slot.position,
        facing: slot.facing,
        carpet,
        balcony: balconySqft(PLANS[plan]),
        price: Math.round((carpet * rate) / 50000) * 50000,
        status: roll < 0.36 ? "sold" : roll < 0.48 ? "held" : "available",
      });
    });
  }
  return units;
}
export const UNITS = seed();
export const floorY = (floor: number) => LOBBY_H + (floor - 1) * 3.3;

export const toWorld = (p: Placement, x: number, z: number): [number, number] => [p.sx * x + p.ox, p.sz * z + p.oz];
export const toLocal = (p: Placement, x: number, z: number): [number, number] => [(x - p.ox) * p.sx, (z - p.oz) * p.sz];

export function formatPrice(n: number) {
  return n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} crore` : `₹${(n / 1e5).toFixed(1)} lakh`;
}
