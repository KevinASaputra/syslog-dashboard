import Link from "next/link";
import { PublicShell } from "@/components/layout/public-shell";
import { SnmpSetupSlideshow } from "@/components/layout/snmp-setup-slideshow";
import { Snmpv2Setup } from "@/components/layout/snmpv2-setup";
import { Snmpv3Setup } from "@/components/layout/snmpv3-setup";
import { Reveal } from "@/components/ui/reveal";

const capabilities = [
  {
    n: "01",
    title: "Every signal, in one place",
    text: "Bring syslog from routers, switches, firewalls, and servers into a searchable event stream.",
  },
  {
    n: "02",
    title: "Know what is online",
    text: "Check reachability, uptime, interfaces, and traffic counters through SNMPv3.",
  },
  {
    n: "03",
    title: "Act before it escalates",
    text: "See device health and recent network events together, with the context your team needs.",
  },
];

function NetworkSketch() {
  return (
    <div
      aria-label="Illustration of monitored network devices"
      role="img"
      className="relative mx-auto aspect-square w-full max-w-[480px] lg:translate-x-3"
    >
      <div className="network-orbit-outer absolute inset-[12%] rounded-full border border-dashed border-[#6e7868]/35" />

      <div className="network-orbit-inner absolute inset-[25%] rounded-full border border-[#6e7868]/25" />

      <svg
        aria-hidden="true"
        className="absolute inset-0 h-full w-full overflow-visible"
        viewBox="0 0 500 500"
        fill="none"
      >
        <defs>
          <filter id="packetGlow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />

            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <path
          d="M250 250 115 140
     M250 250 421 148
     M250 250 378 366
     M250 250 108 356
     M250 250 255 73"
          stroke="#475448"
          strokeWidth="1.5"
          strokeDasharray="6 8"
          opacity="0.55"
        />

        <path
          className="network-flow-line"
          d="M250 250 115 140
     M250 250 421 148
     M250 250 378 366
     M250 250 108 356
     M250 250 255 73"
          stroke="#71875d"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="2 24"
          opacity="0.8"
        />

        <circle
          cx="250"
          cy="250"
          r="18"
          fill="none"
          stroke="#9acb62"
          strokeWidth="2"
          opacity="0.25"
        >
          <animate attributeName="r" values="16;42" dur="2.8s" repeatCount="indefinite" />

          <animate attributeName="opacity" values="0.4;0" dur="2.8s" repeatCount="indefinite" />
        </circle>

        <circle cx="250" cy="250" r="18" fill="none" stroke="#9acb62" strokeWidth="1">
          <animate
            attributeName="r"
            values="16;55"
            dur="2.8s"
            begin="1.4s"
            repeatCount="indefinite"
          />

          <animate
            attributeName="opacity"
            values="0.25;0"
            dur="2.8s"
            begin="1.4s"
            repeatCount="indefinite"
          />
        </circle>

        <path
          className="network-core"
          d="m237 246 13-17 12 20-15 13z"
          fill="#bbf36b"
          stroke="#20251e"
          strokeWidth="3"
        />

        <g>
          <path
            className="network-device"
            style={{ animationDelay: "0s" }}
            d="m105 123 15 5 7 17-10 12-17-7-4-16z"
            fill="#f8a78d"
            stroke="#20251e"
            strokeWidth="3"
          />

          <path
            className="network-device"
            style={{ animationDelay: "-1s" }}
            d="m425 130 16 7 4 17-12 13-17-6-6-16z"
            fill="#c7b7ff"
            stroke="#20251e"
            strokeWidth="3"
            transform="translate(-6 32)"
          />

          <path
            className="network-device"
            style={{ animationDelay: "-2s" }}
            d="m364 346 20 4 7 17-12 14-19-5-6-17z"
            fill="#f4cd68"
            stroke="#20251e"
            strokeWidth="3"
          />

          <path
            className="network-device"
            style={{ animationDelay: "-3s" }}
            d="m96 339 18-8 14 9 1 17-16 12-16-8z"
            fill="#a9c8ee"
            stroke="#20251e"
            strokeWidth="3"
          />

          <path
            className="network-device"
            style={{ animationDelay: "-4s" }}
            d="m240 35 17-8 16 10 1 18-15 10-17-8z"
            fill="#9ed9c0"
            stroke="#20251e"
            strokeWidth="3"
          />
        </g>

        <circle r="3.5" fill="#bbf36b" filter="url(#packetGlow)">
          <animateMotion dur="2.7s" repeatCount="indefinite" path="M255 73 L250 250" />
        </circle>

        <circle r="3" fill="#c7b7ff" filter="url(#packetGlow)">
          <animateMotion
            dur="3.2s"
            begin="0.6s"
            repeatCount="indefinite"
            path="M421 148 L250 250"
          />
        </circle>

        <circle r="3" fill="#f4cd68" filter="url(#packetGlow)">
          <animateMotion
            dur="3.5s"
            begin="1.4s"
            repeatCount="indefinite"
            path="M378 366 L250 250"
          />
        </circle>

        <circle r="3" fill="#a9c8ee" filter="url(#packetGlow)">
          <animateMotion dur="3.1s" begin="2s" repeatCount="indefinite" path="M108 356 L250 250" />
        </circle>

        <circle r="3" fill="#f8a78d" filter="url(#packetGlow)">
          <animateMotion
            dur="3.7s"
            begin="0.9s"
            repeatCount="indefinite"
            path="M115 140 L250 250"
          />
        </circle>
      </svg>

      <div
        className="network-card-float absolute left-1/2 top-[0%] z-10 -translate-x-1/2 -translate-y-[35%]"
        style={
          {
            "--card-rotation": "0deg",
            animationDelay: "-1s",
          } as React.CSSProperties
        }
      >
        <div className="whitespace-nowrap rounded-full border border-[#272c25] bg-[#fffef8] px-3.5 py-2 text-[11px] shadow-[3px_4px_0_#272c25] transition duration-300 hover:-translate-y-1 sm:px-4 sm:text-xs">
          Core router
          <span className="ml-1.5 inline-flex items-center gap-1.5 text-emerald-700 sm:ml-2">
            <span className="network-online-dot h-1.5 w-1.5 rounded-full bg-emerald-600" />
            online
          </span>
        </div>
      </div>

      <div
        className="network-card-float absolute left-[3%] top-[19%] z-10"
        style={
          {
            "--card-rotation": "-1deg",
            animationDelay: "-2.4s",
          } as React.CSSProperties
        }
      >
        <div className="whitespace-nowrap rounded-full border border-[#272c25] bg-[#fffef8] px-3.5 py-2 text-[11px] shadow-[3px_4px_0_#272c25] transition duration-300 hover:-translate-y-1 sm:px-4 sm:text-xs">
          Switch · 24 ports
        </div>
      </div>

      <div
        className="network-card-float absolute right-[0%] top-[32%] z-10"
        style={
          {
            "--card-rotation": "1deg",
            animationDelay: "-3.2s",
          } as React.CSSProperties
        }
      >
        <div className="whitespace-nowrap rounded-full border border-[#272c25] bg-[#fffef8] px-3.5 py-2 text-[11px] shadow-[3px_4px_0_#272c25] transition duration-300 hover:-translate-y-1 sm:px-4 sm:text-xs">
          SNMPv3 · secure
        </div>
      </div>

      <div
        className="network-card-float absolute bottom-[5%] left-[-2%] z-20 w-[235px] sm:left-[1%] sm:w-[250px]"
        style={
          {
            "--card-rotation": "-2deg",
            animationDelay: "-0.8s",
          } as React.CSSProperties
        }
      >
        <div className="network-health-card rounded-2xl border border-[#deded3] bg-[#fffef8] p-4 shadow-[0_16px_50px_#292d2015] transition duration-300 hover:shadow-[0_20px_55px_#292d2022]">
          <p className="text-[10px] uppercase tracking-[.15em] text-[#83877b]">Fleet health</p>

          <p className="mt-1 whitespace-nowrap text-[21px] font-medium tracking-tight sm:text-[22px]">
            All signals, <span className="font-serif italic text-[#71875d]">connected.</span>
          </p>

          <div className="mt-3 flex items-center gap-2 text-xs text-[#677260]">
            <span className="network-online-dot h-2 w-2 rounded-full bg-[#72a65c]" />
            Poller ready · SNMPv3
          </div>
        </div>
      </div>

      <div
        className="network-card-float absolute bottom-[19%] right-[4%] z-10 sm:right-[8%]"
        style={
          {
            "--card-rotation": "-6deg",
            animationDelay: "-4s",
          } as React.CSSProperties
        }
      >
        <div className="whitespace-nowrap rounded-full border border-[#272c25] bg-[#fffef8] px-3.5 py-2 text-[11px] shadow-[3px_4px_0_#272c25] transition duration-300 hover:-translate-y-1 sm:px-4 sm:text-xs">
          Events flowing <span className="network-event-arrow">↗</span>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <PublicShell>
      <main className="overflow-hidden bg-[#f4f3ec] text-[#20251e]">
        <section className="mx-auto grid max-w-7xl items-center gap-4 px-6 pb-16 pt-10 sm:px-10 lg:min-h-[690px] lg:grid-cols-[1fr_.95fr] lg:gap-0 lg:pb-20 lg:pt-4">
          <Reveal className="relative z-10 py-8">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.19em] text-[#52684c]">
              <span className="h-2 w-2 rounded-full bg-[#72a65c]" /> Network operations, made
              visible
            </p>
            <div className="network-health-card">
              <h1 className="mt-7 max-w-3xl text-[clamp(3.4rem,7.5vw,6.6rem)] font-medium leading-[.91] mb-3 tracking-[-.075em]">
                Your network has a story.{" "}
                <span className="font-serif italic text-[#71875d]">See it clearly.</span>
              </h1>
            </div>
            <p className="mt-7 max-w-lg text-base leading-7 text-[#666b60] sm:text-lg">
              Syslog Shadow brings infrastructure events and SNMPv3 device health into one calm,
              clear view.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-5">
              <Link
                className="group inline-flex items-center gap-5 rounded-full bg-[#20251e] px-6 py-4 text-sm font-medium text-white transition hover:bg-[#414b39]"
                href="/login"
              >
                Open your dashboard{" "}
                <span className="text-lg transition-transform group-hover:translate-x-1">↗</span>
              </Link>
              <a
                className="text-sm font-medium text-[#52594e] underline decoration-[#a8b09d] underline-offset-4 hover:text-[#20251e]"
                href="#platform"
              >
                Explore the platform
              </a>
            </div>
            <p className="mt-8 text-xs tracking-wide text-[#888b80]">
              SYSLOG COLLECTION <span className="mx-2">·</span> SNMPv3 MONITORING{" "}
              <span className="mx-2">·</span> BUILT FOR REAL NETWORKS
            </p>
          </Reveal>
          <Reveal delay={0.12} className="relative">
            <div className="absolute inset-[15%] rounded-full bg-[#dfe7d4] blur-3xl" />
            <NetworkSketch />
          </Reveal>
        </section>
        <SnmpSetupSlideshow v3={<Snmpv3Setup continued />} v2c={<Snmpv2Setup />} />
        <section
          id="platform"
          className="border-t border-[#deded3] bg-[#eeeee6] px-6 py-20 sm:px-10 lg:py-28"
        >
          <div className="mx-auto max-w-7xl">
            <Reveal className="mb-10 flex flex-wrap items-end justify-between gap-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.19em] text-[#71875d]">
                  Less noise. More signal.
                </p>
                <h2 className="mt-3 max-w-2xl text-4xl font-medium leading-tight tracking-[-.05em] sm:text-5xl">
                  A clearer picture of what keeps your network running.
                </h2>
              </div>
              <p className="max-w-sm text-sm leading-6 text-[#6e7268]">
                From the first syslog message to the health of each interface, keep essential
                operations in view.
              </p>
            </Reveal>
            <div className="grid gap-4 md:grid-cols-3">
              {capabilities.map((item, index) => (
                <Reveal key={item.n} delay={index * 0.08}>
                  <article className="h-full rounded-3xl border border-[#dcddd3] bg-[#faf9f3] p-7 transition duration-300 hover:-translate-y-1 hover:shadow-[0_18px_40px_#32362710]">
                    <p className="font-mono text-xs text-[#849279]">
                      {item.n} <span className="ml-2">✳</span>
                    </p>
                    <h3 className="mt-9 text-xl font-medium tracking-tight">{item.title}</h3>
                    <p className="mt-3 text-sm leading-6 text-[#6d7168]">{item.text}</p>
                  </article>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
        <section className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-6 py-16 sm:px-10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.19em] text-[#71875d]">
              Built for the infrastructure behind it all
            </p>
            <p className="mt-3 text-2xl font-medium tracking-tight">
              Start with visibility. Grow from there.
            </p>
          </div>
          <Link
            className="rounded-full border border-[#b9beb0] px-5 py-3 text-sm font-medium transition hover:bg-[#e9e9df]"
            href="/login"
          >
            Sign in to Syslog Shadow ↗
          </Link>
        </section>
      </main>
    </PublicShell>
  );
}
