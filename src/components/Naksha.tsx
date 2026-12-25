import { useMemo } from "react";
import { coreOf, LIFT_DOOR, STEPS } from "@/data/core";
import { roomArea, type Item, type Plan, type PlanId, type Room } from "@/data/plans";
import type { Placement } from "@/data/tower";
import { getWalls } from "@/geometry/walls";
import { footprint } from "@/three/walker";

const LINE = "#1a2040";
const FAINT = "#9099bd";

/** Draws one flat in tower coordinates, so mirrored flats read correctly and text never flips. */
export function FlatDrawing({ plan, place, labels = true, dims = false, furniture = true, active, dim, onRoom, k = 1 }: {
  plan: Plan; place: Placement; labels?: boolean; dims?: boolean; furniture?: boolean; active?: string | null; dim?: boolean; onRoom?: (r: Room) => void;
  /** Text and stroke scale. */
  k?: number;
}) {
  const X = (x: number) => place.sx * x + place.ox;
  const Z = (z: number) => place.sz * z + place.oz;
  const rect = (x0: number, z0: number, x1: number, z1: number) => ({
    x: Math.min(X(x0), X(x1)), y: Math.min(Z(z0), Z(z1)), width: Math.abs(x1 - x0), height: Math.abs(z1 - z0),
  });
  const walls = useMemo(() => getWalls(plan), [plan]);
  const rooms = plan.rooms.filter((r) => r.kind !== "core");
  const named = rooms.filter((r) => !["Passage", "Bedroom passage", "West passage", "East passage", "Foyer"].includes(r.name));

  return (
    <g opacity={dim ? 0.4 : 1} style={{ transition: "opacity .2s" }}>
      {rooms.map((r) => (
        <rect key={r.id} {...rect(r.x0, r.z0, r.x1, r.z1)} fill={active === r.id ? "#cf2e58" : r.kind === "bath" || r.kind === "kitchen" ? "#e1e5f3" : "#fbfbfe"} fillOpacity={active === r.id ? 0.28 : 1} />
      ))}
      {plan.balconies.map((b, i) => (
        <rect key={i} {...rect(b.x0, b.z0, b.x1, b.z1)} rx={0.7} fill="#cfe0d6" stroke={FAINT} strokeWidth={0.05 * k} strokeDasharray={`${0.25 * k} ${0.15 * k}`} />
      ))}
      {furniture && plan.items.map((i, n) => <Symbol key={n} i={i} X={X} Z={Z} place={place} />)}
      {walls.map((w, n) => {
        const solid: [number, number][] = [];
        let p = w.from;
        for (const o of w.openings) { solid.push([p, o.from]); p = o.to; }
        solid.push([p, w.to]);
        const R = (a: number, b: number, t = w.t) => (w.axis === "x" ? rect(a, w.at - t / 2, b, w.at + t / 2) : rect(w.at - t / 2, a, w.at + t / 2, b));
        return (
          <g key={n}>
            {solid.map(([a, b], j) => b - a > 0.01 && <rect key={j} {...R(a, b)} fill={LINE} />)}
            {w.openings.map((o, j) => {
              if (o.kind === "window" || o.kind === "slider") {
                return (
                  <g key={j} stroke={LINE} strokeWidth={0.035 * k} fill="none">
                    <rect {...R(o.from, o.to)} fill="#fff" />
                    <rect {...R(o.from, o.to, 0.02)} />
                  </g>
                );
              }
              if (o.kind !== "door") return null;
              const len = o.to - o.from;
              const s = o.swing ?? 1;
              const [h, f] = o.hinge === "to" ? [o.to, o.from] : [o.from, o.to];
              const pt = (along: number, off: number) => (w.axis === "x" ? [X(along), Z(w.at + off)] : [X(w.at + off), Z(along)]);
              const [H, L, F] = [pt(h, 0), pt(h, s * len), pt(f, 0)];
              const cross = (L[0] - H[0]) * (F[1] - H[1]) - (L[1] - H[1]) * (F[0] - H[0]);
              return <path key={j} d={`M${H}L${L}A${len} ${len} 0 0 ${cross > 0 ? 1 : 0} ${F}`} fill="none" stroke={o.entry ? "#cf2e58" : LINE} strokeWidth={0.04 * k} />;
            })}
          </g>
        );
      })}
      {labels && named.map((r) => {
        const w = r.x1 - r.x0, h = r.z1 - r.z0;
        const words = r.name.replace(" and dining", "").replace("bedroom", "bed").replace("Bedroom", "Bed").replace(" room", "");
        const size = Math.min(0.62 * k, (w / words.length) * 1.75);
        const [cx, cy] = [X((r.x0 + r.x1) / 2), Z((r.z0 + r.z1) / 2)];
        return (
          <g key={r.id} textAnchor="middle" fill="#1a2040" pointerEvents="none" style={{ paintOrder: "stroke" }} stroke="#fbfbfe" strokeWidth={0.16 * k} strokeLinejoin="round">
            <text x={cx} y={cy + (dims ? 0 : size * 0.3)} fontSize={size} fontWeight={600}>{words}</text>
            {dims && h > 2.2 && <text x={cx} y={cy + size * 1.05} fontSize={Math.min(size * 0.82, (w / 9) * 1.75)} fill="#565e80">{w.toFixed(1)} × {h.toFixed(1)} m</text>}
          </g>
        );
      })}
      {onRoom && rooms.map((r) => (
        <rect key={r.id} {...rect(r.x0, r.z0, r.x1, r.z1)} fill="transparent" className="cursor-pointer hover:fill-bloom/15" onClick={() => onRoom(r)}><title>{`${r.name}, ${roomArea(r).toFixed(0)} m²`}</title></rect>
      ))}
    </g>
  );
}

function Symbol({ i, X, Z, place }: { i: Item; X: (n: number) => number; Z: (n: number) => number; place: Placement }) {
  const f = footprint(i);
  if (!f || i.k === "rug") return null;
  const [w, d] = f;
  const s = { fill: "#eef0f8", stroke: FAINT, strokeWidth: 0.035 } as const;
  return (
    <g transform={`translate(${X(i.x)} ${Z(i.z)}) scale(${place.sx} ${place.sz}) rotate(${-(i.r ?? 0)})`} {...s}>
      {["coffeeRound", "plant", "floorLamp", "basket"].includes(i.k) ? <circle r={w / 2} /> : i.k === "wc" ? <><rect x={-w / 2} y={-d / 2} width={w} height={0.16} /><ellipse cy={0.08} rx={w / 2} ry={d / 2 - 0.08} /></> : <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={i.k === "bathtub" || i.k === "sofa" ? 0.14 : 0.03} />}
      {i.k === "bed" && <><path d={`M${-w / 2} ${-d / 2 + 0.75}H${w / 2}`} />{[-1, 1].map((q) => <rect key={q} x={(q * w) / 4 - w / 5.5} y={-d / 2 + 0.16} width={w / 2.75} height={0.38} rx={0.08} />)}</>}
      {i.k === "sofa" && <path d={`M${-w / 2 + 0.2} ${d / 2}V${-d / 2 + 0.25}H${w / 2 - 0.2}V${d / 2}M0 ${-d / 2 + 0.25}V${d / 2}`} />}
      {i.k === "wardrobe" && <path d={`M${-w / 2} 0H${w / 2}`} strokeDasharray=".12 .08" />}
      {i.k === "bathtub" && <rect x={-w / 2 + 0.1} y={-d / 2 + 0.1} width={w - 0.2} height={d - 0.2} rx={0.25} />}
      {i.k === "shower" && <path d={`M${-w / 2} ${-d / 2}L${w / 2} ${d / 2}M${w / 2} ${-d / 2}L${-w / 2} ${d / 2}`} />}
      {i.k === "vanity" && <ellipse rx={0.24} ry={0.15} />}
    </g>
  );
}

/** The shared core in tower coordinates: lifts as crossed boxes, the stair with its direction of travel. */
export function CoreDrawing({ id, k = 1 }: { id: PlanId; k?: number }) {
  const c = coreOf(id), { x0, x1, from, to, run } = c.stair;
  const dir = Math.sign(to - from), mid = (x0 + x1) / 2, land = from + dir * run * STEPS;
  const R = (a: number, b: number, p: number, q: number) => ({ x: Math.min(a, p), y: Math.min(b, q), width: Math.abs(p - a), height: Math.abs(q - b) });
  const label = (x: number, y: number, text: string, room: number) => <text x={x} y={y + 0.18 * k} fontSize={Math.min(0.52 * k, room * 0.34)} fontWeight={600} textAnchor="middle" fill={LINE} stroke="#fff" strokeWidth={0.18 * k} strokeLinejoin="round" style={{ paintOrder: "stroke" }}>{text}</text>;
  return (
    <g fill="none" stroke={FAINT} strokeWidth={0.05}>
      <rect {...R(-2.9, c.z0, 2.9, c.z1)} fill="#e8ebf5" stroke="none" />
      {c.shafts.map((s, i) => <rect key={i} {...R(...s)} fill="#cdd3e6" />)}
      {c.walls.map((w, i) => <rect key={i} {...R(...w)} fill={LINE} stroke="none" />)}
      {c.lifts.map((l) => (
        <g key={l.x0}>
          <rect {...R(l.x0 + 0.06, l.z0 + 0.06, l.x1 - 0.06, l.z1 - 0.06)} fill="#fff" stroke={LINE} strokeWidth={0.12} />
          <path d={`M${l.x0 + 0.12} ${l.z0 + 0.12}L${l.x1 - 0.12} ${l.z1 - 0.12}M${l.x1 - 0.12} ${l.z0 + 0.12}L${l.x0 + 0.12} ${l.z1 - 0.12}`} />
          <path d={`M${l.door - LIFT_DOOR / 2} ${l.z1 - 0.06}h${LIFT_DOOR}`} stroke="#cf2e58" strokeWidth={0.16} />
        </g>
      ))}
      <rect {...R(x0, from, x1, to)} fill="#fff" />
      {Array.from({ length: STEPS + 1 }, (_, i) => <path key={i} d={`M${x0} ${from + dir * run * i}H${x1}`} />)}
      <path d={`M${mid} ${from}V${land}`} stroke={LINE} strokeWidth={0.1} />
      <path d={`M${(x0 + mid) / 2} ${from + dir * 0.15}V${land + dir * 0.45}H${(x1 + mid) / 2}V${from + dir * 0.3}m-.16 ${dir * 0.24}l.16 ${dir * -0.24}l.16 ${dir * 0.24}`} stroke={LINE} strokeWidth={0.06} />
      {c.lifts.map((l) => <g key={l.door} stroke="none">{label((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2, "Lift", l.x1 - l.x0)}</g>)}
      <g stroke="none">{label(mid, (from + land) / 2, "Stairs", x1 - x0)}</g>
    </g>
  );
}

/** A single flat type on its own sheet. */
export function PlanSheet({ plan, className }: { plan: Plan; className?: string }) {
  const place: Placement = { sx: 1, sz: 1, ox: 0, oz: 0 };
  const depth = Math.max(plan.depth, ...plan.balconies.map((b) => b.z1));
  return (
    <svg viewBox={`-1.7 -1.5 ${plan.width + 2.6} ${depth + 2.4}`} className={className} role="img" aria-label={`Floor plan of the ${plan.name}`}>
      {plan.id === "penthouse" && <g transform="translate(15 8)"><CoreDrawing id="penthouse" k={0.9} /></g>}
      <FlatDrawing plan={plan} place={place} dims k={plan.id === "penthouse" ? 1.05 : 0.8} />
      <Dimension x0={0} y0={-0.7} x1={plan.width} y1={-0.7} label={`${plan.width.toFixed(1)} m`} />
      <Dimension x0={-0.7} y0={0} x1={-0.7} y1={plan.depth} label={`${plan.depth.toFixed(1)} m`} />
    </svg>
  );
}
function Dimension({ x0, y0, x1, y1, label }: { x0: number; y0: number; x1: number; y1: number; label: string }) {
  const v = x0 === x1;
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const tick = (x: number, y: number) => <path d={`M${x - 0.18} ${y + 0.18}L${x + 0.18} ${y - 0.18}`} />;
  return (
    <g stroke={FAINT} strokeWidth={0.04} fill="none">
      <path d={`M${x0} ${y0}L${x1} ${y1}`} />{tick(x0, y0)}{tick(x1, y1)}
      <text x={mx} y={my - 0.2} fontSize={0.5} fill="#565e80" stroke="none" textAnchor="middle" transform={v ? `rotate(-90 ${mx} ${my})` : undefined}>{label}</text>
    </g>
  );
}
