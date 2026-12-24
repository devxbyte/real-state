import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { SITE_URL } from "@/lib/site";

const COOKIE = "savan_admin";
const HOURS = 12;

const secret = () => {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET is not set. Copy .env.example to .env.local and fill it in.");
  return s;
};
const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
const sign = (v: string) => createHmac("sha256", secret()).update(v).digest("base64url");

export function passwordMatches(input: string) {
  const expected = process.env.ADMIN_PASSWORD;
  return !!expected && same(input, expected);
}
export async function startSession() {
  const expires = String(Date.now() + HOURS * 3600_000);
  (await cookies()).set(COOKIE, `${expires}.${sign(expires)}`, {
    httpOnly: true, sameSite: "lax", secure: SITE_URL.startsWith("https"), path: "/", maxAge: HOURS * 3600,
  });
}
export async function endSession() {
  (await cookies()).delete(COOKIE);
}
export async function isAdmin() {
  const [expires, mac] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
  return !!expires && !!mac && same(mac, sign(expires)) && Number(expires) > Date.now();
}
