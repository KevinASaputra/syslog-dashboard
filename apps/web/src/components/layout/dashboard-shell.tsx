import { can, type Permission } from "@syslog/core/auth";
import Link from "next/link";
import { logout } from "@/features/auth/actions";
import type { SessionUser } from "@/lib/auth/session";

export function DashboardShell({
  user,
  children,
}: Readonly<{ user: SessionUser; children: React.ReactNode }>) {
  const navigation: Array<{ href: string; label: string; permission: Permission }> = [
    { href: "/dashboard", label: "Overview", permission: "dashboard:read" },
    { href: "/dashboard/devices", label: "Devices", permission: "devices:read" },
    { href: "/dashboard/logs", label: "Syslog events", permission: "logs:read" },
  ];
  return (
    <div className="min-h-screen bg-[#f4f3ec] text-[#20251e]">
      <header className="sticky top-0 z-20 border-b border-[#deded3]/90 bg-[#f4f3ec]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4 sm:px-10">
          <Link
            href="/dashboard"
            className="flex items-center gap-3 font-semibold tracking-tight text-[#20251e] transition-opacity hover:opacity-75"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#20251e] font-serif text-lg italic text-[#d8e6c8]">
              S
            </span>
            <span>
              Syslog <span className="font-serif font-normal italic text-[#71875d]">Shadow</span>
            </span>
          </Link>
          <nav aria-label="Dashboard" className="flex flex-wrap items-center gap-1">
            {navigation
              .filter((item) => can(user.role, item.permission))
              .map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-full px-4 py-2.5 text-sm text-[#64695f] transition duration-200 hover:bg-[#e9e9df] hover:text-[#20251e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
                >
                  {item.label}
                </Link>
              ))}
            {user.role === "admin" ? (
              <Link
                href="/dashboard/users"
                className="rounded-full px-4 py-2.5 text-sm text-[#64695f] transition duration-200 hover:bg-[#e9e9df] hover:text-[#20251e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
              >
                Users
              </Link>
            ) : null}
          </nav>
          <div className="flex items-center gap-3">
            <span className="text-right text-sm text-[#64695f]">
              <span className="block font-medium text-[#272b25]">{user.username}</span>
              <span className="text-xs capitalize">{user.role}</span>
            </span>
            <form action={logout}>
              <button
                className="rounded-full bg-[#20251e] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:bg-[#414b39] hover:shadow-md active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
                type="submit"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8 sm:px-10 sm:py-10">
        {children}
      </main>
      <footer className="mx-auto w-full max-w-7xl border-t border-[#deded3] px-6 py-5 text-xs text-[#777c70] sm:px-10">
        Syslog Shadow · Network observability for physical infrastructure
      </footer>
    </div>
  );
}
