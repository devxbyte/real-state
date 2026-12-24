"use client";
import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import hero from "@/data/hero.json";
import { PLANS } from "@/data/plans";
import { formatPrice, planOfFloor } from "@/data/tower";
import { DIVE_MS, useStore } from "@/lib/store";

const FLOOR = hero.floors as [number, number, number][];
const pct = (n: number) => `${n * 100}%`;
const [T0, T1] = hero.tower;

/** The tower as a photograph. A storey lights up under the pointer; choosing it zooms the picture in. */
export function TowerPhoto() {
  const { hover, dive, mode, units, webgl, set, openFloor } = useStore();
  const stage = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState("");
  // Keep the last tile mounted so it is still sharp while zooming back out.
  const [sharp, setSharp] = useState<number | null>(null);
  const near = dive ?? hover;
  useEffect(() => { if (near) setSharp(near); }, [near]);

  useEffect(() => {
    if (!dive) { setZoom(""); return; }
    const el = stage.current!;
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    const [a, b] = FLOOR[dive - 1];
    const s = Math.max(innerWidth / (hero.tile.w * w), innerHeight / (hero.tile.h * h)) * 1.4;
    const x = innerWidth / 2 - el.offsetLeft - ((T0 + T1) / 2) * w * s;
    const y = innerHeight / 2 - el.offsetTop - ((a + b) / 2) * h * s;
    setZoom(`translate3d(${x}px, ${y}px, 0) scale(${s})`);
  }, [dive]);

  const floorAt = (e: PointerEvent) => {
    const b = stage.current!.getBoundingClientRect();
    const [x, y] = [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
    if (x < T0 || x > T1) return null;
    const i = FLOOR.findIndex(([p, q]) => y >= p && y < q);
    return i < 0 ? null : i + 1;
  };
  const choose = (f: number) => (webgl ? openFloor(f) : document.getElementById("prices")?.scrollIntoView());

  const lit = hover && !dive ? hover : null;
  const free = lit ? units.filter((u) => u.floor === lit && u.status === "available") : [];
  const vars = { "--ar": hero.width / hero.height, "--c": (T0 + T1) / 2 } as CSSProperties;
  return (
    <div className="hero-pic absolute inset-0 overflow-hidden bg-sky" aria-hidden>
      <div
        ref={stage} className="stage" style={{ ...vars, transform: zoom || "translate3d(0,0,0) scale(1)", transitionDuration: `${dive ? DIVE_MS + 150 : 900}ms` }}
        onPointerMove={(e) => { if (e.pointerType === "touch" || dive) return; const f = floorAt(e); if (f !== hover) set({ hover: f }); e.currentTarget.style.cursor = f ? "pointer" : ""; }}
        onPointerLeave={() => !dive && set({ hover: null })}
        onClick={(e) => { if (dive || mode !== "tower") return; const f = floorAt(e as unknown as PointerEvent); if (f) choose(f); }}
      >
        <Image src="/tower/tower.webp" alt="" fill priority sizes="(max-aspect-ratio: 185/100) 185vh, 100vw" quality={84} draggable={false} className="select-none" />
        {sharp && (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={sharp} src={`/tower/floor-${sharp}.webp`} alt="" draggable={false} onLoad={(e) => { e.currentTarget.style.opacity = "1"; }}
            className="tile absolute select-none opacity-0 transition-opacity duration-300" style={{ left: pct(hero.tile.x), width: pct(hero.tile.w), top: pct(FLOOR[sharp - 1][2]), height: pct(hero.tile.h) }} />
        )}
        {FLOOR.map(([a, b], i) => (
          <span key={i} className="storey" data-lit={lit === i + 1 || undefined} style={{ left: pct(T0 - 0.004), width: pct(T1 - T0 + 0.008), top: pct(a), height: pct(b - a) }} />
        ))}
        {lit && (
          <div className="storey-tag" style={{ left: pct(T1 + 0.012), top: `max(${pct((FLOOR[lit - 1][0] + FLOOR[lit - 1][1]) / 2)}, 9rem)` }}>
            <b className="display text-4xl">Floor {lit}</b>
            <span className="mt-1 block leading-snug">{PLANS[planOfFloor(lit)].name}</span>
            <span className="block leading-snug">{free.length ? `${free.length} available` : "Sold out"}</span>
            {free.length > 0 && <span className="block leading-snug">From {formatPrice(Math.min(...free.map((u) => u.price)))}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
