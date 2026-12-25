"use client";
import Image from "next/image";
import { useRef, type CSSProperties } from "react";
import { Scroll, useProgress } from "./motion";

const WORDS = "After the rain, the whole city shines. Savan stands in the middle of it, with a planted terrace on every floor and the lights of Jaipur all the way to the horizon.".split(" ");

/** The words fill with colour at reading pace. */
export function Opening() {
  return (
    <Scroll as="section" mode="pass" className="px-5 pb-[14vh] pt-[22vh] md:px-10">
      <p className="words display mx-auto max-w-[68rem] text-[clamp(1.9rem,4.6vw,4.4rem)] !leading-[1.12]" style={{ "--n": WORDS.length } as CSSProperties}>
        {WORDS.map((w, i) => <span key={i} style={{ "--i": i } as CSSProperties}>{w} </span>)}
      </p>
    </Scroll>
  );
}

/** A small window that opens until you are standing in the room. */
export function StepInside() {
  return (
    <Scroll as="section" mode="pin" aria-label="Inside a 3 BHK" className="grow-pin">
      <div className="grow-stage">
        <h2 aria-hidden className="grow-words display"><span>Step</span><span>inside</span></h2>
        <div className="grow-window"><Image src="/scenes/3bhk.webp" alt="Living room of a 3 BHK at night, with the city beyond the glass" fill sizes="max(100vw, 180vh)" className="object-cover" /></div>
        <p className="grow-caption">This is a 3 BHK on the 14th floor. Every home in the tower is furnished like this, and you can walk through all of them.</p>
      </div>
    </Scroll>
  );
}

const clock = (p: number) => {
  const m = Math.round((7 * 60 + p * 14.5 * 60) / 5) * 5, h = Math.floor(m / 60);
  return `${h > 12 ? h - 12 : h}:${String(m % 60).padStart(2, "0")} ${h >= 12 ? "pm" : "am"}`;
};
/** Scrolling moves the clock from morning to night in the same room. */
export function DayToEvening() {
  const ref = useRef<HTMLElement>(null), time = useRef<HTMLSpanElement>(null);
  useProgress(ref, "pin", (p) => { if (time.current) time.current.textContent = clock(p); });
  return (
    <section ref={ref} aria-label="The same room from morning to night" className="day-pin">
      <div className="day-stage">
        <div className="absolute inset-0"><Image src="/scenes/room-day.webp" alt="Penthouse great room in the morning" fill sizes="max(100vw, 180vh)" className="object-cover" /></div>
        <div className="day-evening"><Image src="/scenes/room-eve.webp" alt="The same room at night with the lamps on" fill sizes="max(100vw, 180vh)" className="object-cover" /></div>
        <i aria-hidden className="day-line" />
        <div className="absolute bottom-6 left-5 mr-5 max-w-[24rem] rounded-xl bg-chalk p-6 md:bottom-10 md:left-10">
          <p className="display figures text-5xl"><span ref={time}>7:00 am</span></p>
          <h2 className="mt-3 text-xl font-semibold">One room through the day</h2>
          <p className="mt-1 text-slate">Glass runs from floor to lintel, so the sun crosses the whole great room. After dark, the city takes over.</p>
        </div>
      </div>
    </section>
  );
}
