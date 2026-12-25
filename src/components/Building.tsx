import Image from "next/image";
import type { Unit } from "@/data/tower";
import { Count, Reveal, Scroll } from "./motion";

const SPECS = [
  ["Terraces", "Deep curved slabs that shade the glass and hold built-in planters, watered from stored rain"],
  ["Structure", "Concrete frame around a central core, 3.3 m from floor to floor"],
  ["Floors", "Oak herringbone in the rooms, white marble in the kitchens"],
  ["Windows", "Double-glazed, from floor to lintel, with bronze balcony rails"],
  ["Lifts", "Two passenger lifts and one stair in the core"],
];
const PLANTS = [["Madhumalti", "Champa", "Bougainvillea", "Curry leaf"], ["Money plant", "Ixora", "Jasmine", "Lemongrass"]];

export function Building({ units }: { units: Unit[] }) {
  const terrace = units.reduce((s, u) => s + u.balcony, 0);
  return (
    <section id="terraces" className="overflow-clip bg-ink text-white">
      <Scroll mode="pass" className="marquee display py-16 text-[clamp(3rem,10vw,10rem)] md:py-24">
        {PLANTS.map((row, i) => <p key={i} aria-hidden={i > 0 || undefined}>{[...row, ...row].map((w, k) => <span key={k}>{w}</span>)}</p>)}
      </Scroll>
      <div className="grid lg:grid-cols-2">
        <div className="relative aspect-[4/5] overflow-hidden lg:aspect-auto lg:min-h-[58rem]">
          <Scroll mode="pass" className="drift absolute inset-0"><Image src="/scenes/terrace.webp" alt="Curved terraces at night, with planters and lit rooms behind them" fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" /></Scroll>
        </div>
        <div className="px-5 py-16 md:px-14 md:py-28">
          <Reveal as="h2" kind="lines" className="display text-[clamp(2rem,4.6vw,4.4rem)]"><span className="line"><span>The planting</span></span>{" "}<span className="line"><span>came first</span></span></Reveal>
          <Reveal as="p" delay={120} className="mt-7 max-w-[34rem] text-lg text-mist">Each terrace swings in and out along the building, and no two neighbouring floors swing together. That leaves open sky above the deepest planters, so small trees have room to grow.</Reveal>
          <dl className="figures mt-12 grid grid-cols-3 gap-6">
            {[[22, "planted floors"], [units.length, "homes"], [terrace, "sq ft of terrace"]].map(([n, k]) => <div key={k} className="flex flex-col-reverse justify-end"><dt className="mt-1 leading-tight text-mist">{k}</dt><dd className="display text-[clamp(1.9rem,3.6vw,3.4rem)]"><Count to={n as number} /></dd></div>)}
          </dl>
          <dl className="mt-14 max-w-[38rem]">
            {SPECS.map(([k, v], i) => <Reveal key={k} kind="rule" delay={i * 90} className="grid gap-x-6 py-4 sm:grid-cols-[8rem_1fr]"><dt className="font-semibold">{k}</dt><dd className="text-mist">{v}</dd></Reveal>)}
          </dl>
        </div>
      </div>
    </section>
  );
}
