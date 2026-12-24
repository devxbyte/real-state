"use client";
import { useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode, type RefObject } from "react";

/**
 * Scroll motion for the page. One listener writes an eased 0 to 1 value, --p, on each
 * watched element and CSS does the drawing. With reduced motion the value never moves.
 *
 * pin:   0 when a tall section reaches the top, 1 when it is about to let go.
 * pass:  0 as an element enters from below, 1 once it has left at the top.
 * enter: 0 as an element enters from below, 1 once all of it is on screen.
 * leave: 0 at the top of the screen, 1 once scrolled away.
 */
type Mode = "pin" | "pass" | "enter" | "leave";
interface Watched { el: HTMLElement; mode: Mode; p: number; on?: (p: number) => void }
const watched = new Set<Watched>();
let frame = 0;

const target = ({ el, mode }: Watched) => {
  const b = el.getBoundingClientRect(), vh = innerHeight;
  const p = mode === "pin" ? -b.top / Math.max(1, b.height - vh) : mode === "pass" ? (vh - b.top) / (vh + b.height) : mode === "enter" ? (vh - b.top) / Math.min(vh, b.height) : -b.top / b.height;
  return Math.min(1, Math.max(0, p));
};
function tick() {
  let moving = false;
  const next = [...watched].map((w) => [w, target(w)] as const);
  for (const [w, t] of next) {
    if (w.p === t) continue;
    w.p += (t - w.p) * 0.18;
    if (Math.abs(t - w.p) < 0.0006) w.p = t;
    else moving = true;
    w.el.style.setProperty("--p", w.p.toFixed(4));
    w.on?.(w.p);
  }
  frame = moving ? requestAnimationFrame(tick) : 0;
}
const wake = () => { frame ||= requestAnimationFrame(tick); };

export function useProgress(ref: RefObject<HTMLElement | null>, mode: Mode, on?: (p: number) => void) {
  const call = useRef(on);
  useEffect(() => { call.current = on; });
  useEffect(() => {
    if (!ref.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const w: Watched = { el: ref.current, mode, p: -1, on: (p) => call.current?.(p) };
    w.p = target(w);
    w.el.style.setProperty("--p", w.p.toFixed(4));
    w.on?.(w.p);
    if (!watched.size) { addEventListener("scroll", wake, { passive: true }); addEventListener("resize", wake); }
    watched.add(w);
    return () => { watched.delete(w); if (!watched.size) { removeEventListener("scroll", wake); removeEventListener("resize", wake); } };
  }, [ref, mode]);
}

/** Section or block that carries --p for its children. */
export function Scroll({ as: Tag = "div", mode, ...rest }: { as?: ElementType; mode: Mode; children: ReactNode; className?: string; id?: string; style?: CSSProperties; "aria-label"?: string }) {
  const ref = useRef<HTMLElement>(null);
  useProgress(ref, mode);
  return <Tag ref={ref} {...rest} />;
}

/** Plays its entrance once, when it comes into view. The look is set by `kind` in globals.css. */
export function Reveal({ as: Tag = "div", kind = "up", delay = 0, className = "", ...rest }: { as?: ElementType; kind?: "up" | "wipe" | "lines" | "rule"; delay?: number; className?: string; children?: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const seen = useSeen(ref);
  return <Tag ref={ref} data-seen={seen || undefined} className={`reveal-${kind} ${className}`} style={{ "--delay": `${delay}ms` } as CSSProperties} {...rest} />;
}
function useSeen(ref: RefObject<HTMLElement | null>) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, [ref]);
  return seen;
}

/** Counts up to a figure the first time it is seen. */
export function Count({ to, digits = 0 }: { to: number; digits?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useSeen(ref);
  const show = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  useEffect(() => {
    if (!seen || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let id = 0;
    const t0 = performance.now();
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 1500); if (ref.current) ref.current.textContent = show(to * (1 - (1 - k) ** 4)); if (k < 1) id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  });
  return <span ref={ref}>{show(to)}</span>;
}
