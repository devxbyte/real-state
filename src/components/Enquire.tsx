"use client";
import { useActionState } from "react";
import { sendEnquiry, type FormState } from "@/app/actions";
import { PLANS } from "@/data/plans";
import type { Unit } from "@/data/tower";
import { useStore } from "@/lib/store";
import { Reveal, Scroll } from "./motion";
import Image from "next/image";

export function Enquire({ units }: { units: Unit[] }) {
  const [state, action, busy] = useActionState<FormState, FormData>(sendEnquiry, {});
  const { enquiryUnit, set } = useStore();
  const err = (k: string) => state.errors?.[k];
  const props = (k: string) => ({ id: k, name: k, defaultValue: state.values?.[k], "aria-invalid": !!err(k), "aria-describedby": err(k) ? `${k}-error` : undefined, className: "field mt-1" });
  const note = (k: string) => err(k) && <p id={`${k}-error`} className="mt-1 text-[#b3261e]">{err(k)}</p>;
  return (
    <section id="visit" className="relative overflow-clip px-5 pb-44 pt-20 md:px-10 md:py-36">
      <Scroll mode="pass" className="drift absolute inset-0"><Image src="/scenes/city.webp" alt="" fill sizes="max(100vw, 200vh)" className="object-cover object-bottom" /></Scroll>
      <div className="relative grid gap-10 md:grid-cols-2 md:gap-16">
        <div>
          <Reveal as="h2" kind="lines" className="display text-[clamp(2.2rem,6vw,6rem)]"><span className="line"><span>Come up and</span></span>{" "}<span className="line"><span>see the lights</span></span></Reveal>
          <Reveal as="p" delay={150} className="mt-6 max-w-[28rem] text-xl">Leave your number and the flat you liked. We will call to agree a time, and take you up to that floor.</Reveal>
        </div>
        {state.ok ? (
          <div role="status" className="self-start rounded-xl bg-chalk p-8"><h3 className="display text-3xl">Visit requested</h3><p className="mt-3">We have your details and will call the number you gave.</p></div>
        ) : (
          <form action={action} noValidate className="grid gap-5 rounded-xl bg-chalk p-6 sm:grid-cols-2 md:p-8">
            <div><label htmlFor="name" className="font-medium">Name</label><input {...props("name")} autoComplete="name" required />{note("name")}</div>
            <div><label htmlFor="phone" className="font-medium">Mobile number</label><input {...props("phone")} type="tel" autoComplete="tel" required />{note("phone")}</div>
            <div><label htmlFor="email" className="font-medium">Email (optional)</label><input {...props("email")} type="email" autoComplete="email" />{note("email")}</div>
            <div><label htmlFor="unit" className="font-medium">Flat</label>
              <select id="unit" name="unit" className="field mt-1" value={enquiryUnit} onChange={(e) => set({ enquiryUnit: e.target.value })}><option value="">Not sure yet</option>{units.filter((u) => u.status !== "sold" || u.id === enquiryUnit).map((u) => <option key={u.id} value={u.id}>{u.id}, {PLANS[u.plan].name}</option>)}</select>{note("unit")}</div>
            <div className="sm:col-span-2"><label htmlFor="message" className="font-medium">Anything we should know (optional)</label><textarea {...props("message")} rows={3} />{note("message")}</div>
            <input name="company" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
            <div className="flex flex-wrap items-center gap-4 sm:col-span-2"><button className="btn btn-main" disabled={busy}>{busy ? "Sending…" : "Request a visit"}</button>{state.message && <p role="alert" className="text-[#b3261e]">{state.message}</p>}</div>
          </form>
        )}
      </div>
    </section>
  );
}
