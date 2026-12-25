/** Camera and storey sizes shared by the tower render and the hero assembly. */
export const H = 3.3, LOBBY = 6.4, STOREYS = 6;
const yaw = -0.5, pitch = 0.075;
// Looking slightly up and in from the left, with parallel lines of sight.
const F = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const R = [Math.cos(yaw), 0, -Math.sin(yaw)];
const U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
export const project = (p) => [R, U].map((a) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2]);
/** On-screen height of one storey, in metres. */
export const RISE = H * U[1];
export const CAM = {
  axes: [R, U, F],
  views: {
    storeys: { x0: -19, x1: 19, y0: LOBBY - 0.5, y1: LOBBY + STOREYS * H + 8 },
    base: { x0: -36, x1: 36, y0: -4, y1: LOBBY + 4 },
  },
};
/** The same viewpoint for the city: an eye 14 m up and 170 m away, measured on the plane of the tower. */
const D = 170, HM = 110, W = HM * 1.848, AT = 0.685;
const f = [-Math.sin(yaw), -Math.cos(yaw)], r = [Math.cos(yaw), -Math.sin(yaw)];
export const VIEW = { eye: [-f[0] * D, 14, -f[1] * D], f, r, d: D, x0: -AT * W, x1: (1 - AT) * W, y0: -13, y1: HM - 13, at: AT };

/** The drone's circuit: one lap at constant distance, climbing from the street to above the rooftops and back. */
export const KEYS = 60;
const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
export function droneView(turn) {
  const a = yaw + turn * 2 * Math.PI, side = Math.min(turn, 1 - turn), up = 14 + 50 * ease(side / 0.16);
  const f = [-Math.sin(a), -Math.cos(a)], r = [Math.cos(a), -Math.sin(a)];
  return { ...VIEW, eye: [-f[0] * D, up, -f[1] * D], f, r };
}
