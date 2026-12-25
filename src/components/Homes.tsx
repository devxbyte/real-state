"use client";
import Image from "next/image";
import type { CSSProperties } from "react";
import { PLANS, balconySqft, carpetSqft, type PlanId } from "@/data/plans";
import { formatPrice, type Unit } from "@/data/tower";
import { useStore } from "@/lib/store";
import { Reveal, Scroll } from "./motion";
import { PlanSheet } from "./Naksha";

const TEXT: Record<PlanId, { floors: string; copy: string; alt: string }> = {
  "2bhk": { floors: "1 to 8", copy: "A corner home with two bedrooms on the outside wall. The dining table sits between the kitchen and the terrace, so breakfast gets the morning sun.", alt: "Living and dining room of the 2 BHK" },
  "3bhk": { floors: "9 to 19", copy: "Half a floor, open at both ends. A breeze crosses the whole flat, and the bedrooms sit behind a passage of their own, away from guests.", alt: "Living room of the 3 BHK" },
  penthouse: { floors: "20 to 22", copy: "The whole storey is one home. Two bedroom wings meet at a great room as wide as the tower, with a terrace along its full front.", alt: "Great room of the penthouse" },
};
const SHADE = ["bg-white", "bg-mist", "bg-ink text-white"];

export function Homes({ units }: { units: Unit[] }) {
  const openFloor = useStore((s) => s.openFloor);
  const ids = Object.keys(TEXT) as PlanId[];
  return (
    <section id="homes" className="px-3 py-20 md:px-6 md:py-28">
      <Reveal as="h2" kind="lines" className="display px-2 text-[clamp(2.2rem,6vw,6rem)] md:px-4"><span className="line"><span>Three ways to live</span></span>{" "}<span className="line"><span>above the city</span></span></Reveal>
      <div className="mt-10 space-y-4 md:mt-16">
        {ids.map((id, n) => {
          const plan = PLANS[id], t = TEXT[id];
          const all = units.filter((u) => u.plan === id), open = all.filter((u) => u.status === "available");
          const from = Math.min(...(open.length ? open : all).map((u) => u.price));
          const dark = n === 2;
          return (
            // The next card slides over this one, which shrinks back as it is covered.
            <Scroll key={id} mode="leave" className="stack" style={{ "--n": n } as CSSProperties}>
              <article className={`stack-card ${SHADE[n]}`}>
                <div className="relative overflow-hidden rounded-xl max-lg:aspect-[16/11] lg:col-span-7">
                  <Scroll mode="pass" className="drift absolute inset-0"><Image src={`/scenes/${id}.webp`} alt={t.alt} fill sizes="(min-width: 1024px) max(60vw, 150vh), 100vw" className="object-cover" /></Scroll>
                </div>
                <div className="flex min-h-0 flex-col p-3 lg:col-span-5 lg:p-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-6"><h3 className="display text-4xl">{plan.name}</h3><p className="figures text-xl font-semibold">From {formatPrice(from)}</p></div>
                  <p className="mt-3 max-w-[34rem]">{t.copy}</p>
                  <dl className="figures mt-4 grid grid-cols-2 gap-x-6 gap-y-1">
                    {[["Floors", t.floors], ["Carpet", `${carpetSqft(plan).toLocaleString("en-IN")} sq ft`], ["Terrace", `${balconySqft(plan)} sq ft`], ["Available", `${open.length} of ${all.length}`]].map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className={dark ? "text-mist" : "text-slate"}>{k}</dt><dd className="font-semibold">{v}</dd></div>)}
                  </dl>
                  <Reveal kind="wipe" delay={150} className="mt-5 min-h-0 flex-1 overflow-hidden rounded-lg bg-chalk p-1"><PlanSheet plan={plan} className="mx-auto size-full max-lg:max-h-[30rem]" /></Reveal>
                  <button type="button" className="btn btn-main mt-5 self-start" onClick={() => { const u = open[Math.floor(open.length / 2)] ?? all[0]; openFloor(u.floor, u.id); }}>Walk through this home</button>
                </div>
              </article>
            </Scroll>
          );
        })}
      </div>
    </section>
  );
}
