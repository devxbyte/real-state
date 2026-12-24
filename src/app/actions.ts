"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { UNITS } from "@/data/tower";
import { addEnquiry, setUnitStatus } from "@/lib/db";
import { endSession, isAdmin, passwordMatches, startSession } from "@/lib/auth";
import { allow } from "@/lib/rate-limit";

export interface FormState {
  ok?: boolean;
  message?: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
}
const isUnit = (id: string) => UNITS.some((u) => u.id === id);

const enquiry = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(80, "Use 80 characters or fewer."),
  phone: z
    .string()
    .transform((s) => s.replace(/[\s()-]/g, ""))
    .refine((s) => /^(\+91|0)?[6-9]\d{9}$/.test(s) || /^\+(?!91)\d{8,15}$/.test(s), "Enter a 10-digit mobile number, or include your country code."),
  email: z.union([z.literal(""), z.email("Enter an address like name@example.com, or leave this empty.")]),
  unit: z.string().refine((s) => s === "" || isUnit(s), "Choose a flat from the list."),
  message: z.string().trim().max(1000, "Use 1,000 characters or fewer."),
});

export async function sendEnquiry(_: FormState, form: FormData): Promise<FormState> {
  const get = (k: string) => String(form.get(k) ?? "");
  const values = { name: get("name"), phone: get("phone"), email: get("email").trim(), unit: get("unit"), message: get("message") };
  // Hidden field that only bots fill in.
  if (get("company")) return { ok: true };
  const parsed = enquiry.safeParse(values);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { errors, values };
  }
  if (!(await allow("enquiry", 5, 10))) return { message: "Too many requests from this connection. Try again in 10 minutes.", values };
  addEnquiry(parsed.data);
  return { ok: true };
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  if (!(await allow("login", 8, 15))) return { message: "Too many attempts. Try again in 15 minutes." };
  if (!passwordMatches(String(form.get("password") ?? ""))) return { message: "That password is not right." };
  await startSession();
  redirect("/admin");
}
export async function logout() {
  await endSession();
  redirect("/admin/login");
}
export async function changeStatus(form: FormData) {
  if (!(await isAdmin())) redirect("/admin/login");
  const unit = String(form.get("unit"));
  const status = z.enum(["available", "held", "sold"]).parse(form.get("status"));
  if (isUnit(unit)) setUnitStatus(unit, status);
  revalidatePath("/admin");
}
