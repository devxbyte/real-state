"use client";
import { useMemo, useState, type CSSProperties } from "react";
import { PLANS, type PlanId } from "@/data/plans";
import { formatPrice, type Unit } from "@/data/tower";
import { useStore } from "@/lib/store";
import { Reveal } from "./motion";
import { Status } from "./Status";

const LIMIT = 10;

export function PriceList({ units }: { units: Unit[] }) {
  const [plan, setPlan] = useState<PlanId | "all">("all");
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [sort, setSort] = useState<"price" | "floor">("price");
  const [all, setAll] = useState(false);
  const { openFloor } = useStore();
  const rows = useMemo(
    () => units.filter((u) => (plan === "all" || u.plan === plan) && (!onlyOpen || u.status === "available")).sort((a, b) => (sort === "price" ? a.price - b.price : b.floor - a.floor || a.id.localeCompare(b.id))),
    [units, plan, onlyOpen, sort],
  );
  const shown = all ? rows : rows.slice(0, LIMIT);
  return (
    <section id="prices" className="px-5 py-20 md:px-10 md:py-32">
      <div className="grid gap-14 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-8">
          <Reveal as="h2" kind="lines" className="display text-[clamp(2.2rem,6vw,6rem)]"><span className="line"><span>Prices, floor</span></span>{" "}<span className="line"><span>by floor</span></span></Reveal>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 md:mt-12">
            <label className="flex items-center gap-2"><span>Home</span>
              <select className="field !w-auto" value={plan} onChange={(e) => setPlan(e.target.value as PlanId | "all")}><option value="all">All types</option>{Object.values(PLANS).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            </label>
            <label className="flex items-center gap-2"><span>Sort by</span>
              <select className="field !w-auto" value={sort} onChange={(e) => setSort(e.target.value as "price" | "floor")}><option value="price">Lowest price</option><option value="floor">Highest floor</option></select>
            </label>
            <label className="flex min-h-11 items-center gap-2.5"><input type="checkbox" className="size-5 accent-leaf" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} />Available only</label>
          </div>
          {rows.length ? (
            <table className="figures mt-6 w-full text-left">
              <thead><tr className="border-b-2 border-mist [&>th]:py-2 [&>th]:pr-3 [&>th]:font-semibold"><th>Flat</th><th>Home</th><th className="hidden md:table-cell">Faces</th><th className="hidden sm:table-cell">Carpet</th><th>Price</th>{!onlyOpen && <th className="hidden sm:table-cell">Status</th>}<th><span className="sr-only">Open</span></th></tr></thead>
              <tbody>
                {shown.map((u, i) => (
                  <tr key={u.id} style={{ "--i": i % LIMIT } as CSSProperties} className={`row border-b border-white/15 [&>td]:py-2.5 [&>td]:pr-3 ${u.status === "sold" ? "text-[#9aa2c4]" : ""}`}>
                    <td className="font-semibold">{u.id}</td><td className="narrow md:[font-stretch:100%]">{PLANS[u.plan].name}</td><td className="hidden md:table-cell">{u.facing}</td><td className="hidden whitespace-nowrap sm:table-cell">{u.carpet.toLocaleString("en-IN")} sq ft</td><td className="whitespace-nowrap font-medium">{formatPrice(u.price)}</td>
                    {!onlyOpen && <td className="hidden sm:table-cell"><Status status={u.status} /></td>}
                    <td className="text-right"><button type="button" className="rounded-md px-2 pb-1 pt-1.5 font-semibold text-lamp underline-offset-4 hover:underline" onClick={() => openFloor(u.floor, u.id)} aria-label={`View flat ${u.id} in the tower`}>View</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="mt-8 rounded-lg bg-mist p-6">Nothing matches these filters. Try another home type, or untick “Available only”.</p>}
          {rows.length > LIMIT && <button type="button" className="btn btn-line mt-6" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length} flats`}</button>}
        </div>
        <Loan className="lg:col-span-4" />
      </div>
    </section>
  );
}

function Loan({ className }: { className: string }) {
  const [price, setPrice] = useState(200);
  const [down, setDown] = useState(20);
  const [years, setYears] = useState(20);
  const [rate, setRate] = useState(8.5);
  const loan = price * 1e5 * (1 - down / 100);
  const r = rate / 1200, n = years * 12;
  const emi = (loan * r * (1 + r) ** n) / ((1 + r) ** n - 1);
  const slider = (label: string, value: string, v: number, set: (n: number) => void, min: number, max: number, step: number) => (
    <label className="mt-5 block"><span className="flex justify-between"><span>{label}</span><b className="figures font-semibold">{value}</b></span><input type="range" className="mt-1 h-8 w-full accent-leaf" min={min} max={max} step={step} value={v} onChange={(e) => set(+e.target.value)} /></label>
  );
  return (
    <aside className={`h-fit rounded-xl bg-mist p-6 md:p-8 lg:sticky lg:top-6 ${className}`}>
      <h3 className="text-xl font-semibold">Your monthly payment</h3>
      <p className="display figures mt-3 text-4xl" aria-live="polite">₹{Math.round(emi).toLocaleString("en-IN")}</p>
      {slider("Flat price", formatPrice(price * 1e5), price, setPrice, 90, 750, 5)}
      {slider("Down payment", `${down}%`, down, setDown, 10, 80, 5)}
      {slider("Loan term", `${years} years`, years, setYears, 5, 30, 1)}
      {slider("Interest", `${rate.toFixed(2)}%`, rate, setRate, 7, 12, 0.05)}
      <p className="mt-5 text-slate">Based on a loan of {formatPrice(loan)}. This is an estimate and leaves out taxes, stamp duty and registration.</p>
    </aside>
  );
}
