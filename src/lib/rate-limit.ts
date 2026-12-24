import "server-only";
import { headers } from "next/headers";

const hits = new Map<string, { n: number; until: number }>();

/** Per-process limiter: enough for one server. Returns false once the caller is over the limit. */
export async function allow(scope: string, max: number, minutes: number) {
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").pop()?.trim() ?? "local";
  const key = `${scope}:${ip}`;
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
  const e = hits.get(key);
  if (!e || e.until < now) {
    hits.set(key, { n: 1, until: now + minutes * 60_000 });
    return true;
  }
  return ++e.n <= max;
}
