import { FLOORS, LOBBY_H } from "@/data/tower";

/**
 * The drone lap. `turn` runs from 0 at the opening view to 1 back where it began.
 * The camera path matches scripts/tower-camera.mjs, so storeys can be found on any frame.
 */
export const LAP = 12;
export const FPS = 25;
const FRAMES = LAP * FPS;
/** The picture plane at the tower, in metres. */
const [D, HIGH, TOP, WIDE, AT] = [170, 110, 97, 110 * 1.848, 0.685];

const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
export const wrap = (t: number) => t - Math.floor(t);
/** Middle of the frame that shows this view, in seconds. */
export const timeOf = (turn: number) => (Math.min(FRAMES - 1, Math.floor(wrap(turn) * FRAMES)) + 0.5) / FPS;

/** Where each storey sits on the picture, as fractions of its size. */
export function storeysAt(turn: number) {
  const t = wrap(turn), a = -0.5 + t * 2 * Math.PI, [c, s] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
  const eye = 14 + 50 * ease(Math.min(t, 1 - t) / 0.16);
  const front = Math.min(13.7 / Math.max(s, 1e-3), 9.2 / Math.max(c, 1e-3)), half = 7.8 * c + 3.3 * s + 6.4;
  const line = (f: number) => (TOP - eye - ((LOBBY_H + (f - 1) * 3.3 + 0.2 - eye) * D) / (D - front)) / HIGH;
  return {
    x0: AT - half / WIDE, x1: AT + half / WIDE,
    floors: Array.from({ length: FLOORS }, (_, i) => [line(i + 2), line(i + 1)] as [number, number]),
  };
}
