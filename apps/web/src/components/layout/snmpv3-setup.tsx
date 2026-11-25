import { Reveal } from "@/components/ui/reveal";

export function Snmpv3Setup() {
  return (
    <section
      id="snmpv3-setup"
      className="border-t border-[#deded3] bg-[#f4f3ec] px-6 py-20 sm:px-10 lg:py-28"
    >
      <div className="mx-auto max-w-7xl">
        <Reveal className="mb-10 grid gap-6 lg:grid-cols-[1fr_.65fr] lg:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.19em] text-[#71875d]">
              From device to dashboard
            </p>
            <h2 className="mt-3 max-w-2xl text-4xl font-medium leading-tight tracking-tighter sm:text-5xl">
              Bring{" "}
              <span className="font-serif italic text-white bg-[#20251e]  [clip-path:polygon(4%_0,100%_0,96%_100%,0_100%)] rounded-bl-xl rounded-tr-xl px-4 pb-2">
                your network
              </span>{" "}
              into view.
            </h2>
          </div>
          <p className="max-w-xl text-sm leading-6 text-[#6e7268]">
            Connect physical switches, routers, and servers with SNMPv3. Setup labels vary by
            vendor; use these steps as your checklist.
          </p>
        </Reveal>
        <div className="mb-8 overflow-hidden rounded-3xl border border-[#dcddd3] bg-[#faf9f3] p-5 sm:p-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#71875d]">
                SNMPv3 polling path
              </p>
              <p className="mt-1 text-xs text-[#6d7168]">
                Encrypted read-only requests stay on your private network.
              </p>
            </div>
            <span className="inline-flex items-center gap-2 rounded-full border border-[#d5ddce] bg-[#edf1e8] px-3 py-1.5 text-xs font-medium text-[#536b46]">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#71875d] opacity-40 motion-reduce:animate-none" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#71875d]" />
              </span>
              Polling path
            </span>
          </div>
          <svg
            aria-labelledby="snmp-flow-title snmp-flow-description"
            className="h-auto w-full overflow-visible"
            role="img"
            viewBox="0 0 900 210"
          >
            <title id="snmp-flow-title">SNMPv3 device polling path</title>
            <desc id="snmp-flow-description">
              Read-only SNMPv3 requests travel from a network device through a private poller to the
              monitoring dashboard.
            </desc>
            <defs>
              <linearGradient id="snmp-route" x1="0" x2="1">
                <stop offset="0%" stopColor="#a9b997" />
                <stop offset="52%" stopColor="#71875d" />
                <stop offset="100%" stopColor="#67a7a0" />
              </linearGradient>
              <filter id="snmp-glow" x="-100%" y="-100%" width="300%" height="300%">
                <feGaussianBlur stdDeviation="5" />
              </filter>
            </defs>
            <path
              d="M150 92 H750"
              fill="none"
              stroke="#e1e5da"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <path
              className="snmp-route-dash"
              d="M150 92 H750"
              fill="none"
              stroke="url(#snmp-route)"
              strokeWidth="2"
              strokeDasharray="7 11"
              strokeLinecap="round"
            />
            <circle
              className="snmp-packet-motion"
              r="8"
              fill="#71875d"
              filter="url(#snmp-glow)"
              opacity=".4"
            >
              <animateMotion dur="3.6s" repeatCount="indefinite" path="M150 92 H750" />
            </circle>
            <circle className="snmp-packet-motion" r="4.5" fill="#71875d">
              <animateMotion dur="3.6s" repeatCount="indefinite" path="M150 92 H750" />
            </circle>
            <circle cx="150" cy="92" r="47" fill="#71875d" opacity=".06" />
            <circle cx="450" cy="92" r="57" fill="#71875d" opacity=".08" />
            <circle cx="750" cy="92" r="47" fill="#67a7a0" opacity=".08" />
            <rect x="124" y="66" width="52" height="52" rx="16" fill="#edf1e8" stroke="#cbd5c0" />
            <path
              d="M136 80h28v20h-28zM142 104h16m-8-4v4"
              fill="none"
              stroke="#536b46"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <rect x="416" y="58" width="68" height="68" rx="21" fill="#e5ecdd" stroke="#b9c8ad" />
            <path
              d="M434 78h32v28h-32zM440 84h20m-20 7h12m-12 7h16"
              fill="none"
              stroke="#536b46"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <rect x="724" y="66" width="52" height="52" rx="16" fill="#e9f1ee" stroke="#c1d8d1" />
            <path
              d="M736 102V88m9 14V80m9 22V94m9 8V84"
              fill="none"
              stroke="#527f73"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <circle cx="450" cy="92" r="46" fill="none" stroke="#9ead90" strokeDasharray="2 7" />
            <circle className="snmp-flow-orbit" r="3.5" fill="#71875d">
              <animateMotion
                dur="8s"
                repeatCount="indefinite"
                path="M450 46 A46 46 0 1 1 449.9 46"
              />
            </circle>
            <circle className="snmp-flow-orbit" r="2.5" fill="#67a7a0">
              <animateMotion
                dur="8s"
                begin="-4s"
                repeatCount="indefinite"
                path="M450 46 A46 46 0 1 1 449.9 46"
              />
            </circle>
            <text x="150" y="162" textAnchor="middle" fill="#20251e" fontSize="15" fontWeight="600">
              Network device
            </text>
            <text x="150" y="181" textAnchor="middle" fill="#6d7168" fontSize="12">
              SNMPv3 · read-only
            </text>
            <text x="450" y="162" textAnchor="middle" fill="#20251e" fontSize="15" fontWeight="600">
              Private poller
            </text>
            <text x="450" y="181" textAnchor="middle" fill="#6d7168" fontSize="12">
              UDP 161 · authorized source
            </text>
            <text x="750" y="162" textAnchor="middle" fill="#20251e" fontSize="15" fontWeight="600">
              Dashboard
            </text>
            <text x="750" y="181" textAnchor="middle" fill="#6d7168" fontSize="12">
              Health · uptime · interfaces
            </text>
          </svg>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-[#e4e5dc] pt-4 text-xs text-[#6d7168] sm:justify-between">
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#71875d]" />
              Encrypted SNMPv3 request
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#67a7a0]" />
              Metrics and interface status
            </span>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              n: "01",
              title: "Enable SNMPv3",
              text: "Create a read-only user on your device. Prefer authPriv with SHA authentication and AES privacy where supported.",
            },
            {
              n: "02",
              title: "Allow the poller",
              text: "Permit UDP 161 from the poller's private IP in the device ACL and firewall. Never expose SNMP to the public internet.",
            },
            {
              n: "03",
              title: "Register the device",
              text: "In the dashboard, add its reachable address and enter matching SNMPv3 username, security level, and credentials.",
            },
            {
              n: "04",
              title: "Verify polling",
              text: "Check device status, uptime, and interfaces in the dashboard. If offline, verify credentials, route, and UDP 161 access.",
            },
          ].map((step) => (
            <Reveal key={step.n} delay={Number(step.n) * 0.08}>
              <article className="h-full rounded-3xl border border-[#dcddd3] bg-[#faf9f3] p-6 transition duration-300 motion-safe:hover:-translate-y-1 hover:border-[#b9c8ad] hover:shadow-[0_18px_40px_#32362710] motion-reduce:transition-none">
                <p className="font-mono text-xs text-[#849279]">{step.n}</p>
                <h3 className="mt-6 text-lg font-medium tracking-tight">{step.title}</h3>
                <p className="mt-3 text-sm leading-6 text-[#6d7168]">{step.text}</p>
              </article>
            </Reveal>
          ))}
        </div>
        <p className="mt-5 text-xs leading-5 text-[#6e7268]">
          SNMPv3 credentials are encrypted at rest. Keep device management traffic on a private
          network or restricted tunnel.
        </p>
      </div>
    </section>
  );
}
