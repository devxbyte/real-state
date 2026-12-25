import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { changeStatus, logout } from "@/app/actions";
import { STATUS_LABEL } from "@/components/Status";
import { PLANS } from "@/data/plans";
import { formatPrice, type UnitStatus } from "@/data/tower";
import { isAdmin } from "@/lib/auth";
import { getEnquiries, getUnits } from "@/lib/db";

export const metadata: Metadata = { title: "Sales desk", robots: { index: false } };

export default async function Admin() {
  if (!(await isAdmin())) redirect("/admin/login");
  const units = getUnits();
  const enquiries = getEnquiries();
  const count = (s: UnitStatus) => units.filter((u) => u.status === s);
  const when = (s: string) => new Date(`${s.replace(" ", "T")}Z`).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
  return (
    <main className="min-h-svh bg-chalk"><div className="mx-auto max-w-6xl px-5 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="display text-4xl">Sales desk</h1>
        <div className="flex gap-2"><a className="btn btn-line" href="/">View site</a><form action={logout}><button className="btn btn-ink">Sign out</button></form></div>
      </header>
      <p className="figures mt-4 text-lg">{count("available").length} available, {count("held").length} on hold, {count("sold").length} sold. Sold value {formatPrice(count("sold").reduce((s, u) => s + u.price, 0))}.</p>
      <section className="mt-10">
        <h2 className="text-2xl font-semibold">Enquiries</h2>
        {enquiries.length ? (
          <div className="mt-3 overflow-x-auto"><table className="figures w-full min-w-[44rem] text-left">
            <thead><tr className="border-b-2 border-ink [&>th]:py-2 [&>th]:pr-4"><th>Received</th><th>Name</th><th>Contact</th><th>Flat</th><th>Message</th></tr></thead>
            <tbody>{enquiries.map((e) => <tr key={e.id} className="border-b border-mist align-top [&>td]:py-2.5 [&>td]:pr-4"><td className="whitespace-nowrap">{when(e.created_at)}</td><td className="font-medium">{e.name}</td><td><a className="underline" href={`tel:${e.phone}`}>{e.phone}</a>{e.email && <a className="block underline" href={`mailto:${e.email}`}>{e.email}</a>}</td><td>{e.unit || "Not sure"}</td><td className="max-w-xs">{e.message}</td></tr>)}</tbody>
          </table></div>
        ) : <p className="mt-3 rounded-lg bg-mist p-5">No enquiries yet. Visit requests from the site will appear here.</p>}
      </section>
      <section className="mt-12">
        <h2 className="text-2xl font-semibold">Flats</h2>
        <ul className="mt-3 grid gap-x-10 md:grid-cols-2">
          {units.map((u) => (
            <li key={u.id} className="figures flex items-center justify-between gap-3 border-b border-mist py-2">
              <span><b className="inline-block w-14 font-semibold">{u.id}</b>{PLANS[u.plan].name}<span className="block text-slate">{formatPrice(u.price)}</span></span>
              <form action={changeStatus} className="flex gap-2">
                <input type="hidden" name="unit" value={u.id} />
                <select key={u.status} name="status" defaultValue={u.status} aria-label={`Status of flat ${u.id}`} className="field !min-h-10 !w-auto">{(Object.keys(STATUS_LABEL) as UnitStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select>
                <button className="btn btn-line !min-h-10 !px-3">Save</button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </div></main>
  );
}
