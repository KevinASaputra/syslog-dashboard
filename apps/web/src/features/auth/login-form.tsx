"use client";

import { useActionState } from "react";
import { PasswordInput } from "@/components/ui/password-input";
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
      <div>
        <label htmlFor="login-password" className="block text-sm text-slate-300">
          Password
        </label>
        <PasswordInput
          id="login-password"
          autoComplete="current-password"
          name="password"
          required
          maxLength={1024}
          className="glass-input mt-2"
        />
      </div>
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
