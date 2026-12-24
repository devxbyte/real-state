"use client";
import { useActionState } from "react";
import { login, type FormState } from "@/app/actions";

export default function Login() {
  const [state, action, busy] = useActionState<FormState, FormData>(login, {});
  return (
    <main className="grid min-h-svh place-items-center bg-ink p-5">
      <form action={action} className="w-full max-w-sm rounded-xl bg-chalk p-8">
        <h1 className="display text-3xl">Sales team sign in</h1>
        <label htmlFor="password" className="mt-6 block font-medium">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="field mt-1" aria-invalid={!!state.message} aria-describedby="login-error" />
        <p id="login-error" role="alert" className="mt-1 min-h-6 text-[#b3261e]">{state.message}</p>
        <button className="btn btn-ink mt-2 w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}
