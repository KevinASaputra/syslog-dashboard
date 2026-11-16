import Link from "next/link";

export function PublicShell({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="min-h-screen bg-[#f4f3ec] text-[#20251e]">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5 sm:px-10">
        <Link href="/" className="flex items-center gap-3 font-semibold tracking-tight">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#20251e] font-serif text-lg italic text-[#d8e6c8]">
            S
          </span>
          <span>
            Syslog <span className="font-serif font-normal italic text-[#71875d]">Shadow</span>
          </span>
        </Link>
        <nav
          aria-label="Main navigation"
          className="flex items-center gap-5 text-sm text-[#5e6459]"
        >
          <Link className="transition hover:text-[#20251e]" href="/#platform">
            Platform
          </Link>
          <Link
            className="rounded-full bg-[#20251e] px-5 py-2.5 text-white transition hover:bg-[#414b39]"
            href="/login"
          >
            Sign in <span aria-hidden="true">↗</span>
          </Link>
        </nav>
      </header>
      {children}
      <footer className="border-t border-[#deded3] px-6 py-7 text-xs text-[#777c70] sm:px-10">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-3">
          <span>Syslog Shadow · Network observability for physical infrastructure</span>
          <span>Signals in. Clarity out.</span>
        </div>
      </footer>
    </div>
  );
}
