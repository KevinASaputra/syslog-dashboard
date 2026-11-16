import Link from "next/link";
import { redirect } from "next/navigation";
import { PublicShell } from "@/components/layout/public-shell";
import { LoginForm } from "@/features/auth/login-form";
import { getCurrentUser } from "@/lib/auth/session";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/dashboard");
  return (
    <PublicShell>
      <main className="relative isolate flex min-h-[calc(100vh-5rem)] items-center justify-center overflow-hidden px-6 py-16 sm:py-20">
        <div
          aria-hidden="true"
          className="absolute left-[12%] top-[18%] -z-10 h-64 w-64 rounded-full bg-[#dfe7d4] blur-3xl"
        />
        <div
          aria-hidden="true"
          className="absolute bottom-[8%] right-[12%] -z-10 h-56 w-56 rounded-full bg-[#eee5d7] blur-3xl"
        />
        <section className="login-card w-full max-w-md rounded-[2rem] border border-[#deded3] bg-[#fffef8]/90 p-8 shadow-[0_24px_80px_#292d2015] backdrop-blur sm:p-10">
          <Link
            href="/"
            className="inline-flex items-center gap-3 text-sm font-semibold tracking-tight text-[#20251e]"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#20251e] font-serif text-lg italic text-[#d8e6c8]">
              S
            </span>
            Syslog{" "}
            <span className="-ml-3 font-serif font-normal italic text-[#71875d]">Shadow</span>
          </Link>
          <p className="mt-10 text-xs font-semibold uppercase tracking-[0.2em] text-[#71875d]">
            Secure access · Network operations
          </p>
          <h1 className="mt-3 text-4xl font-medium tracking-[-0.06em] text-[#20251e]">
            Welcome back.
          </h1>
          <p className="mb-8 mt-3 text-sm leading-6 text-[#6d7168]">
            Sign in to your Syslog Shadow operations workspace.
          </p>
          <LoginForm />
          <p className="mt-7 border-t border-[#e4e3da] pt-5 text-xs leading-5 text-[#85877d]">
            Secure access for your infrastructure team. SNMP credentials stay encrypted.
          </p>
        </section>
      </main>
    </PublicShell>
  );
}
