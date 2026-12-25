let last = 0;
if (typeof window !== "undefined") for (const e of ["scroll", "pointermove", "touchmove", "wheel"]) addEventListener(e, () => { last = performance.now(); }, { passive: true, capture: true });

const idle = () => new Promise<void>((ok) => ("requestIdleCallback" in window ? requestIdleCallback(() => ok(), { timeout: 1500 }) : setTimeout(ok, 120)));

/** Resolves once the visitor has been still for a moment, so background work never lands in the middle of a scroll. */
export async function calm() {
  for (;;) {
    const left = 350 - (performance.now() - last);
    if (left <= 0) break;
    await new Promise((r) => setTimeout(r, left));
  }
  await idle();
}
