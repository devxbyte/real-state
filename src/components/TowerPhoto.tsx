"use client";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import hero from "@/data/hero.json";
import { PLANS } from "@/data/plans";
import { formatPrice, planOfFloor } from "@/data/tower";
import { LAP, storeysAt, timeOf, wrap } from "@/lib/drone";
import { calm } from "@/lib/calm";
import { DIVE_MS, useStore } from "@/lib/store";

const FLOOR = hero.floors as [number, number, number][];
const pct = (n: number) => `${n * 100}%`;
const [T0, T1] = hero.tower;
const still = { x0: T0, x1: T1, floors: FLOOR.map(([a, b]) => [a, b] as [number, number]) };

/**
 * The tower as a photograph, and as a drone lap that can be flown or dragged round.
 * A storey lights up under the pointer; choosing it zooms the picture in.
 */
export function TowerPhoto() {
  const { hover, dive, mode, units, webgl, drone, set, openFloor } = useStore();
  const stage = useRef<HTMLDivElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const [zoom, setZoom] = useState("");
  // Keep the last tile mounted so it is still sharp while zooming back out.
  const [sharp, setSharp] = useState<number | null>(null);
  const near = dive ?? hover;
  useEffect(() => { if (near && !useStore.getState().drone) setSharp(near); }, [near]);

  /* The lap: `at` follows `to`, and the film is asked for a new frame only once it has shown the last. */
  const lap = useRef({ at: 0, to: 0, raf: 0, drag: null as null | { x: number; y: number; to: number; id: number; moved: boolean }, skip: false }).current;
  const [turn, setTurn] = useState(0);
  const [shown, setShown] = useState(false);
  const [source, setSource] = useState("");
  const [playing, setPlaying] = useState(false);

  // Fetched once the page has settled, or at once when asked for.
  const load = useCallback(() => setSource((s) => s || `/skyline/drone${Math.min(innerWidth, innerHeight) * devicePixelRatio < 760 || innerWidth < 768 ? "-s" : ""}.mp4`), []);
  useEffect(() => {
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const t = setTimeout(() => calm().then(() => { if (useStore.getState().mode === "tower" && scrollY < innerHeight * 0.5) load(); }), 4000);
    return () => clearTimeout(t);
  }, [load]);

  const step = useCallback(() => {
    lap.raf = 0;
    const v = film.current;
    if (!v) return;
    if (!v.paused) lap.at = lap.to = v.currentTime / LAP;
    else {
      const gap = lap.to - lap.at;
      if (Math.abs(gap) > 0.0004) lap.at += gap * 0.2; else lap.at = lap.to;
      if (!v.seeking && v.readyState > 0) { const t = timeOf(lap.at); if (Math.abs(v.currentTime - t) > 0.01) v.currentTime = t; }
    }
    setTurn(wrap(lap.at));
    const settled = v.paused && lap.at === lap.to && !v.seeking && Math.abs(v.currentTime - timeOf(lap.at)) < 0.03;
    if (!settled && useStore.getState().drone) lap.raf = requestAnimationFrame(step);
  }, [lap]);
  const wake = useCallback(() => { lap.raf ||= requestAnimationFrame(step); }, [lap, step]);
  const enter = useCallback(() => { load(); if (!useStore.getState().drone) { lap.at = lap.to = 0; set({ drone: true, hover: null }); } }, [lap, load, set]);

  const fly = () => {
    enter();
    const v = film.current;
    if (v && !v.paused) { v.pause(); return; }
    if (v && v.getAttribute("src")) { v.currentTime = timeOf(lap.at); v.play().catch(() => {}); } else setPlaying(true);
  };
  const leave = () => { film.current?.pause(); setPlaying(false); set({ drone: false, hover: null }); };
  // The first press may come before the film has an address.
  useEffect(() => { if (playing && source && film.current?.paused) film.current.play().catch(() => {}); }, [source, playing]);
  // Nothing plays out of sight.
  useEffect(() => { if (mode !== "tower" || dive) film.current?.pause(); }, [mode, dive]);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => { if (!e.isIntersecting) film.current?.pause(); });
    seen.observe(stage.current!);
    return () => { seen.disconnect(); cancelAnimationFrame(lap.raf); };
  }, [lap]);

  const flying = drone && shown;
  const place = flying ? storeysAt(turn) : still;
  const spot = useRef(place);
  useEffect(() => { spot.current = place; });

  useEffect(() => {
    if (!dive) { setZoom(""); return; }
    const el = stage.current!;
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    const [a, b] = spot.current.floors[dive - 1];
    const s = Math.max(innerWidth / (hero.tile.w * w), innerHeight / (hero.tile.h * h)) * 1.4;
    const x = innerWidth / 2 - el.offsetLeft - ((T0 + T1) / 2) * w * s;
    const y = innerHeight / 2 - el.offsetTop - ((a + b) / 2) * h * s;
    setZoom(`translate3d(${x}px, ${y}px, 0) scale(${s})`);
  }, [dive]);

  const floorAt = (e: { clientX: number; clientY: number }) => {
    const b = stage.current!.getBoundingClientRect(), p = spot.current;
    const [x, y] = [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
    if (x < p.x0 || x > p.x1) return null;
    const i = p.floors.findIndex(([a, c]) => y >= a && y < c);
    return i < 0 ? null : i + 1;
  };
  const choose = (f: number) => (webgl ? openFloor(f) : document.getElementById("prices")?.scrollIntoView());

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dive || mode !== "tower") return;
    const d = lap.drag;
    if (d) {
      const dx = e.clientX - d.x;
      if (!d.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - d.y)) {
        enter(); film.current?.pause();
        d.moved = true; d.x = e.clientX; d.to = lap.to; e.currentTarget.setPointerCapture(d.id); set({ hover: null });
      }
      // Dragging right brings the left side of the building round.
      if (d.moved) { lap.to = d.to - (e.clientX - d.x) / Math.max(620, innerWidth * 0.95); wake(); e.currentTarget.style.cursor = "grabbing"; }
      return;
    }
    if (e.pointerType === "touch") return;
    const f = film.current && !film.current.paused ? null : floorAt(e);
    if (f !== hover) set({ hover: f });
    e.currentTarget.style.cursor = f ? "pointer" : "grab";
  };
  const drop = (e: PointerEvent<HTMLDivElement>) => { lap.skip = !!lap.drag?.moved; lap.drag = null; e.currentTarget.style.cursor = "grab"; };

  const lit = hover && !dive ? hover : null;
  const free = lit ? units.filter((u) => u.floor === lit && u.status === "available") : [];
  const vars = { "--ar": hero.width / hero.height, "--c": (T0 + T1) / 2 } as CSSProperties;
  const moving = playing && drone;
  return (
    <>
      <div className="hero-pic absolute inset-0 overflow-hidden bg-sky" aria-hidden>
        <div
          ref={stage} className="stage" style={{ ...vars, touchAction: "pan-y", transform: zoom || "translate3d(0,0,0) scale(1)", transitionDuration: `${dive ? DIVE_MS + 150 : 900}ms` }}
          onPointerDown={(e) => { if (!e.button && !dive && mode === "tower") { lap.drag = { x: e.clientX, y: e.clientY, to: lap.to, id: e.pointerId, moved: false }; lap.skip = false; load(); } }}
          onPointerMove={onMove} onPointerUp={drop} onPointerCancel={drop}
          onPointerLeave={() => { if (!dive && !lap.drag?.moved) { lap.drag = null; set({ hover: null }); } }}
          onClick={(e) => { if (lap.skip) { lap.skip = false; return; } if (dive || mode !== "tower") return; const f = floorAt(e); if (f) choose(f); }}
        >
          <Image src="/skyline/tower.webp" alt="" fill priority sizes="(max-aspect-ratio: 185/100) 185vh, 100vw" quality={84} draggable={false} className="select-none" />
          <video
            ref={film} src={source || undefined} muted playsInline loop preload="auto" tabIndex={-1} disableRemotePlayback
            className={`film absolute inset-0 size-full object-fill transition-opacity duration-700 ${flying ? "opacity-100" : "opacity-0"}`}
            onLoadedData={() => { setShown(true); wake(); }} onSeeked={wake} onPlay={() => { setPlaying(true); wake(); }} onPause={() => { setPlaying(false); lap.to = lap.at; wake(); }}
          />
          {sharp && !drone && (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={sharp} src={`/skyline/floor-${sharp}.webp`} alt="" draggable={false} onLoad={(e) => { e.currentTarget.style.opacity = "1"; }}
              className="tile absolute select-none opacity-0 transition-opacity duration-300" style={{ left: pct(hero.tile.x), width: pct(hero.tile.w), top: pct(FLOOR[sharp - 1][2]), height: pct(hero.tile.h) }} />
          )}
          {place.floors.map(([a, b], i) => (
            <span key={i} className="storey" data-lit={lit === i + 1 || undefined} style={{ left: pct(place.x0 - 0.004), width: pct(place.x1 - place.x0 + 0.008), top: pct(a), height: pct(b - a) }} />
          ))}
          {lit && (
            <div className="storey-tag" style={{ left: pct(place.x1 + 0.012), top: `max(${pct((place.floors[lit - 1][0] + place.floors[lit - 1][1]) / 2)}, 9rem)` }}>
              <b className="display text-4xl">Floor {lit}</b>
              <span className="mt-1 block leading-snug">{PLANS[planOfFloor(lit)].name}</span>
              <span className="block leading-snug">{free.length ? `${free.length} available` : "Sold out"}</span>
              {free.length > 0 && <span className="block leading-snug">From {formatPrice(Math.min(...free.map((u) => u.price)))}</span>}
            </div>
          )}
        </div>
      </div>
      {mode === "tower" && !dive && (
        <div role="group" aria-label="Drone view" className="drone">
          <button type="button" className="btn btn-ink" onClick={fly}>
            <svg viewBox="0 0 16 16" className="mr-2 -mt-0.5 size-4" fill="currentColor" aria-hidden>{moving ? <path d="M3.5 2.5h3v11h-3zM9.500 2.5h3v11h-3z" /> : <path d="M4 2.2v11.6L13.500 8z" />}</svg>
            {moving ? "Pause" : "Fly around"}
          </button>
          {drone && (
            <>
              <input type="range" min={0} max={359} step={1} value={Math.round(turn * 360) % 360} aria-label="Turn around the tower" aria-valuetext={`${Math.round(turn * 360) % 360} degrees`} className="w-40 accent-bloom md:w-64"
                onChange={(e) => { film.current?.pause(); lap.to = +e.target.value / 360; lap.at = wrap(lap.at); wake(); }} />
              <button type="button" className="btn btn-ink" onClick={leave}>Front view</button>
            </>
          )}
          {!drone && <span className="hidden font-medium text-white md:block">or drag the picture to circle the tower</span>}
        </div>
      )}
    </>
  );
}
