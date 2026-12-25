"use client";
import dynamic from "next/dynamic";
import { Component, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PLANS, roomArea } from "@/data/plans";
import { FLOORS, formatPrice, planOfFloor, toWorld, type Unit } from "@/data/tower";
import { pose, useStore, walkTo } from "@/lib/store";
import { CoreDrawing, FlatDrawing } from "./Naksha";
import { TowerPhoto } from "./TowerPhoto";
import { Status } from "./Status";
import { useProgress } from "./motion";

const Scene = dynamic(() => import("@/three/Scene"), { ssr: false });

class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { useStore.getState().set({ webgl: false, mode: "tower" }); }
  render() { return this.state.failed ? null : this.props.children; }
}
const hasWebgl = () => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } };

export function Explorer({ units }: { units: Unit[] }) {
  const { mode, floor, loading, webgl, set, close } = useStore();
  const [show, setShow] = useState(false);
  const panel = useRef<HTMLElement>(null);
  useProgress(panel, "leave");

  useEffect(() => {
    set({ units });
    const ok = hasWebgl();
    set({ webgl: ok });
    setShow(ok);
  }, [units, set]);

  useEffect(() => {
    document.documentElement.style.overflow = mode === "tower" ? "" : "hidden";
    if (mode === "tower") return;
    window.scrollTo({ top: 0, behavior: "instant" });
    panel.current?.focus({ preventScroll: true });
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("keydown", esc);
    return () => { removeEventListener("keydown", esc); document.documentElement.style.overflow = ""; };
  }, [mode, close]);

  return (
    <section ref={panel} tabIndex={-1} id="top" aria-label="Tower explorer" className="relative h-svh min-h-[600px] overflow-hidden bg-sky outline-none">
      <TowerPhoto />
      {show && webgl && <div className={`absolute inset-0 transition-[opacity,visibility] duration-500 ${mode !== "tower" && !loading ? "opacity-100" : "invisible opacity-0"}`}><Guard><Scene /></Guard></div>}
      <div key={mode} aria-hidden className={`${mode === "walk" ? "dip" : "opacity-0"} pointer-events-none absolute inset-0 bg-ink`} />
      {mode === "tower" && <TowerView />}
      {mode === "floor" && <FloorPanel key={floor} />}
      {mode === "walk" && <WalkPanel />}
      <p role="status" className={`pointer-events-none absolute left-1/2 top-6 -translate-x-1/2 rounded-md bg-ink px-4 pb-1.5 pt-2 text-white transition-opacity ${loading && mode !== "tower" ? "opacity-100" : "opacity-0"}`}>{loading ? `Furnishing floor ${floor}…` : ""}</p>
    </section>
  );
}

function TowerView() {
  const dive = useStore((s) => s.dive);
  const day = useStore((s) => s.day);
  const tint = `transition-colors duration-500 ${day > 0.5 ? "text-ink" : "text-white"}`;
  return (
    <div className={`transition-opacity duration-300 ${dive ? "pointer-events-none opacity-0" : ""}`}>
      <div className="hero-shade" style={{ opacity: 1 - day }} />
      <div className="hero-shade hero-haze" style={{ opacity: day }} />
      <header className={`${tint} pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center gap-9 px-5 pt-5 *:pointer-events-auto md:px-10 md:pt-7`}>
        <a href="#top" className="display text-2xl">Savan <span lang="hi" className="ml-1 font-normal">सावन</span></a>
        <nav aria-label="Page" className="!pointer-events-none flex flex-1 items-center gap-6 pt-0.5 font-medium *:pointer-events-auto">
          <a className="link hidden md:block" href="#homes">Homes</a>
          <a className="link hidden md:block" href="#terraces">Terraces</a>
          <a className="link hidden md:block" href="#prices">Prices</a>
          <a className="btn btn-line ml-auto" href="#visit">Book a visit</a>
        </nav>
      </header>
      <div className={`hero-copy ${tint} pointer-events-none absolute inset-x-0 top-[5.4rem] px-5 md:px-10 beside:top-[19svh]`}>
        <h1 className="display text-[clamp(2.3rem,6.4vw,6.6rem)]"><span className="line"><span>Every floor</span></span>{" "}<span className="line"><span>is a garden</span></span></h1>
        <p className="rise mt-6 hidden max-w-[26rem] text-xl leading-snug beside:block">Savan is a 22-storey tower in the middle of Jaipur. Pick a floor on the building to see its plan, its prices and its furnished rooms.</p>
      </div>
      <FloorScale />
    </div>
  );
}

/** Floors as marks on a measuring staff, ground to sky. The marks swell around the pointer. */
function FloorScale() {
  const { hover, set, openFloor, units, webgl } = useStore();
  return (
    <nav aria-label="Choose a floor" className="scale" onPointerLeave={() => set({ hover: null })}>
      {Array.from({ length: FLOORS }, (_, i) => FLOORS - i).map((f) => {
        const open = units.some((u) => u.floor === f && u.status === "available");
        const near = hover ? Math.max(0, 1 - Math.abs(hover - f) / 3.5) : 0;
        return (
          <button key={f} type="button" onPointerEnter={() => set({ hover: f })} onFocus={() => set({ hover: f })} onClick={() => (webgl ? openFloor(f) : document.getElementById("prices")?.scrollIntoView())}
            aria-label={`Floor ${f}, ${PLANS[planOfFloor(f)].name}${open ? "" : ", sold out"}`} data-on={hover === f || undefined} data-sold={!open || undefined}
            style={{ "--near": near, "--i": FLOORS - f } as CSSProperties} className="figures">
            <span>{f}</span><i />
          </button>
        );
      })}
    </nav>
  );
}

function FloorPanel() {
  const { floor, unit: unitId, units, set, openFloor, walk, close, evening } = useStore();
  const onFloor = units.filter((u) => u.floor === floor);
  const unit = onFloor.find((u) => u.id === unitId) ?? onFloor[0];
  if (!unit) return null;
  const plan = PLANS[unit.plan];
  const rooms = plan.rooms.filter((r) => ["living", "bed", "kitchen", "study"].includes(r.kind) && r.id !== "foyer" && r.id !== "utility");
  return (
    <>
      <div className="absolute left-4 top-4 z-10 flex flex-wrap gap-2 md:left-10 md:top-7">
        <button type="button" onClick={close} className="btn btn-ink">Back to tower</button>
        <LightSwitch evening={evening} onChange={(v) => set({ evening: v, day: v ? 0 : 1 })} />
      </div>
      <aside aria-label={`Floor ${floor}`} className="absolute inset-x-0 bottom-0 z-10 max-h-[56svh] overflow-y-auto rounded-t-2xl bg-chalk p-5 md:inset-y-5 md:left-auto md:right-5 md:max-h-none md:w-[27.5rem] md:rounded-2xl md:p-6">
        <div className="flex items-center justify-between">
          <h2 className="display text-4xl md:text-5xl">Floor {floor}</h2>
          <div className="flex gap-1.5">
            <button type="button" aria-label="One floor down" disabled={floor === 1} onClick={() => openFloor(floor - 1)} className="btn btn-line !min-h-11 !px-3.5 disabled:opacity-30"><Chevron down /></button>
            <button type="button" aria-label="One floor up" disabled={floor === FLOORS} onClick={() => openFloor(floor + 1)} className="btn btn-line !min-h-11 !px-3.5 disabled:opacity-30"><Chevron /></button>
          </div>
        </div>
        <svg viewBox="-16.6 -10.6 33.2 21.2" className="mt-4 w-full rounded-lg bg-mist/60" role="group" aria-label={`Plan of floor ${floor}`}>
          <CoreDrawing id={unit.plan} k={1.35} />
          {onFloor.map((u) => {
            const c = toWorld(u.place, PLANS[u.plan].width / 2, PLANS[u.plan].depth / 2);
            const chosen = u.id === unit.id;
            return (
              <g key={u.id} role="button" tabIndex={0} aria-pressed={chosen} aria-label={`Flat ${u.id}, ${u.status}`} className="cursor-pointer"
                onClick={() => set({ unit: u.id })} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); set({ unit: u.id }); } }}>
                <FlatDrawing plan={PLANS[u.plan]} place={u.place} labels={false} dim={!chosen} k={1.5} />
                <rect x={Math.min(toWorld(u.place, 0, 0)[0], toWorld(u.place, PLANS[u.plan].width, 0)[0])} y={Math.min(toWorld(u.place, 0, 0)[1], toWorld(u.place, 0, PLANS[u.plan].depth)[1])} width={PLANS[u.plan].width} height={PLANS[u.plan].depth} fill="transparent" stroke={chosen ? "#cf2e58" : "none"} strokeWidth=".28" />
                <g transform={`translate(${c[0]} ${c[1]})`}><rect x="-2.1" y="-1" width="4.2" height="2" rx=".4" fill={chosen ? "#cf2e58" : "#1a2040"} /><text y=".5" textAnchor="middle" fontSize="1.35" fontWeight="700" fill="#fff">{u.id}</text></g>
              </g>
            );
          })}
        </svg>
        <div className="mt-5 flex items-baseline justify-between gap-3">
          <h3 className="text-xl font-semibold">Flat {unit.id}, {plan.name}</h3>
          <Status status={unit.status} />
        </div>
        <p className="display figures mt-1 text-3xl">{formatPrice(unit.price)}</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" className="btn btn-main" onClick={() => walk(unit.id)}>Walk inside</button>
          <button type="button" className="btn btn-line" onClick={() => { set({ enquiryUnit: unit.id, mode: "tower", dive: null }); setTimeout(() => document.getElementById("visit")?.scrollIntoView(), 60); }}>Book a visit</button>
        </div>
        <dl className="figures mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
          {[["Carpet area", `${unit.carpet.toLocaleString("en-IN")} sq ft`], ["Terrace", `${unit.balcony} sq ft`], ["Faces", unit.facing], ["Position", unit.position], ["Shared core", "2 lifts, 1 stair"]].map(([k, v]) => <div key={k} className="contents"><dt className="text-slate">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
        </dl>
        <h4 className="mt-5 font-semibold">Room sizes</h4>
        <dl className="figures mt-1 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
          {rooms.map((r) => <div key={r.id} className="contents"><dt className="text-slate">{r.name}</dt><dd className="text-right">{(r.x1 - r.x0).toFixed(1)} × {(r.z1 - r.z0).toFixed(1)} m, {Math.round(roomArea(r) * 10.764)} sq ft</dd></div>)}
        </dl>
      </aside>
    </>
  );
}
const Chevron = ({ down }: { down?: boolean }) => <svg viewBox="0 0 16 16" className={`size-4 ${down ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M3 10.5 8 5.5l5 5" /></svg>;

function LightSwitch({ evening, onChange }: { evening: boolean; onChange: (v: boolean) => void }) {
  return (
    <div role="group" aria-label="Light" className="flex rounded-lg bg-ink p-1 text-white">
      {[["Day", false], ["Night", true]].map(([l, v]) => (
        <button key={String(l)} type="button" aria-pressed={evening === v} onClick={() => onChange(v as boolean)} className={`rounded-md px-4 pb-1 pt-1.5 font-semibold transition-colors ${evening === v ? "bg-white text-ink" : "hover:bg-white/12"}`}>{l}</button>
      ))}
    </div>
  );
}

function WalkPanel() {
  const { unit: unitId, units, room, close, evening, set } = useStore();
  const [map, setMap] = useState(true);
  const [hint, setHint] = useState(true);
  const marker = useRef<SVGGElement>(null);
  const unit = units.find((u) => u.id === unitId)!;
  const plan = PLANS[unit.plan];
  useEffect(() => {
    const draw = () => marker.current?.setAttribute("transform", `translate(${pose.x} ${pose.z}) rotate(${(-pose.heading * 180) / Math.PI})`);
    pose.listeners.add(draw);
    draw();
    const t = setTimeout(() => setHint(false), 9000);
    return () => { pose.listeners.delete(draw); clearTimeout(t); };
  }, [map]);

  const corners = [toWorld(unit.place, 0, 0), toWorld(unit.place, plan.width, Math.max(plan.depth, ...plan.balconies.map((b) => b.z1)))];
  const [x0, x1] = [Math.min(corners[0][0], corners[1][0]), Math.max(corners[0][0], corners[1][0])];
  const [z0, z1] = [Math.min(corners[0][1], corners[1][1]), Math.max(corners[0][1], corners[1][1])];
  const stops = plan.rooms.filter((r) => !["passage", "core"].includes(r.kind) && r.id !== "foyer");
  const go = (x: number, z: number) => { walkTo.current?.(x, z, true); setHint(false); };
  const here = plan.rooms.find((r) => r.name === room);
  return (
    <>
      <div className="absolute left-4 top-4 z-10 flex flex-wrap gap-2 md:left-8 md:top-7">
        <button type="button" onClick={close} className="btn btn-ink">Leave flat {unit.id}</button>
        <LightSwitch evening={evening} onChange={(v) => set({ evening: v, day: v ? 0 : 1 })} />
      </div>
      <p className={`pointer-events-none absolute left-1/2 top-24 w-max max-w-[88vw] -translate-x-1/2 rounded-md bg-ink px-4 pb-2 pt-2.5 text-center text-white transition-opacity duration-500 md:top-8 ${hint ? "opacity-100" : "opacity-0"}`}>
        <span className="hidden md:inline">Drag to look, click the floor to walk, or use W A S D</span><span className="md:hidden">Drag to look, tap the floor to walk</span>
      </p>
      <div className="absolute bottom-4 left-4 z-10 max-w-[calc(100vw-2rem)] rounded-xl bg-chalk/95 p-3 md:bottom-7 md:left-8">
        <div className="flex items-center justify-between gap-6">
          <p aria-live="polite" className="font-semibold">{room ?? "Entrance"}{here && <span className="figures ml-2 font-normal text-slate">{Math.round(roomArea(here) * 10.764)} sq ft</span>}</p>
          <button type="button" aria-expanded={map} onClick={() => setMap(!map)} className="rounded-md px-2 pb-0.5 pt-1 text-slate hover:bg-ink/8">{map ? "Hide plan" : "Show plan"}</button>
        </div>
        {map && (
          <>
            <svg viewBox={`${x0 - 0.5} ${z0 - 0.5} ${x1 - x0 + 1} ${z1 - z0 + 1}`} className={`mt-2 ${plan.id === "penthouse" ? "h-36 md:h-52" : plan.id === "3bhk" ? "h-44 md:h-80" : "h-36 md:h-64"}`} aria-label="Plan. Select a room to walk there.">
              {plan.id === "penthouse" && <CoreDrawing id="penthouse" k={1.2} />}
              <FlatDrawing plan={plan} place={unit.place} active={here?.id} k={plan.id === "penthouse" ? 1.35 : 1} onRoom={(r) => go((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2)} />
              <g ref={marker} pointerEvents="none"><path d="M0 0L-1.5 2.6A3 3 0 0 0 1.5 2.6Z" fill="#cf2e58" opacity=".4" /><circle r=".33" fill="#cf2e58" stroke="#fff" strokeWidth=".11" /></g>
            </svg>
            <label className="mt-2 block md:hidden"><span className="sr-only">Go to room</span>
              <select className="w-full rounded-md bg-ink/8 px-2 py-2" value="" onChange={(e) => { const r = stops.find((s) => s.id === e.target.value); if (r) go((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2); }}>
                <option value="" className="text-ink">Go to a room</option>{stops.map((r) => <option key={r.id} value={r.id} className="text-ink">{r.name}</option>)}
              </select>
            </label>
          </>
        )}
      </div>
      <nav aria-label="Rooms" className="absolute bottom-7 right-8 z-10 hidden max-w-[34rem] flex-wrap justify-end gap-1.5 md:flex">
        {[...stops.map((r) => ({ id: r.id, name: r.name, x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 })), ...plan.balconies.map((b, i) => ({ id: `b${i}`, name: "Terrace", x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 }))].map((r) => (
          <button key={r.id} type="button" onClick={() => go(r.x, r.z)} className={`rounded-md px-3.5 pb-1.5 pt-2 font-medium transition-colors ${room === r.name ? "bg-bloom text-white" : "bg-chalk/95 text-ink hover:bg-white"}`}>{r.name}</button>
        ))}
      </nav>
    </>
  );
}
