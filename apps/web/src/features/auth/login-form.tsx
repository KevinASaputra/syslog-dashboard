"use client";

import { useActionState } from "react";
import { login } from "./actions";

const initialState = { error: "" };

export function LoginForm() {
  const [state, action, pending] = useActionState(login, initialState);
  return (
    <form action={action} className="space-y-5">
      <label className="block text-sm text-slate-300">
        Username
        <input
          autoComplete="username"
          name="username"
          required
          maxLength={80}
          className="glass-input mt-2"
        />
      </label>
      <label className="block text-sm text-slate-300">
        Password
        <input
          autoComplete="current-password"
          name="password"
          type="password"
          required
          maxLength={1024}
          className="glass-input mt-2"
        />
      </label>
      {state.error ? (
        <p role="alert" className="text-sm text-rose-300">
          {state.error}
        </p>
      ) : null}
      <button disabled={pending} className="glass-button w-full" type="submit">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
