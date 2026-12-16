import Link from "next/link";
import { SnmpSetupSlideshow } from "@/components/layout/snmp-setup-slideshow";
import { Snmpv2Setup } from "@/components/layout/snmpv2-setup";
import { Snmpv3Setup } from "@/components/layout/snmpv3-setup";
import { Reveal } from "@/components/ui/reveal";
import { getDashboardData } from "@/features/dashboard/queries";
import { requirePermission } from "@/lib/auth/require-permission";

const severityNames = [
  "Emergency",
  "Alert",
  "Critical",
  "Error",
  "Warning",
  "Notice",
  "Info",
  "Debug",
];

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ snmp?: string | string[] }>;
}) {
  const { snmp } = await searchParams;
  if (snmp === "v2c" || snmp === "v3") {
    await requirePermission("devices:read");
    return (
      <SnmpSetupSlideshow
        embedded
        initialVersion={snmp === "v2c" ? "SNMPv2c" : "SNMPv3"}
        v3={<Snmpv3Setup embedded />}
        v2c={<Snmpv2Setup embedded />}
      />
    );
  }

  await requirePermission("dashboard:read");
  let data = null;
  try {
    data = await getDashboardData();
  } catch {
    data = null;
  }
  const summary = data?.summary ?? { total: 0, up: 0, down: 0 };
  const metrics = [
    {
      label: "Registered devices",
      value: summary.total,
      note: "Fleet inventory",
      mark: "◉",
      color: "text-[#71875d]",
      tone: "bg-[#e9eee3]",
    },
    {
      label: "Online",
      value: summary.up,
      note: "SNMP reachable",
      mark: "↗",
      color: "text-[#527345]",
      tone: "bg-[#e6eddf]",
    },
    {
      label: "Offline",
      value: summary.down,
      note: "Check connectivity",
      mark: "↘",
      color: "text-[#a65345]",
      tone: "bg-[#f4e7e2]",
    },
    {
      label: "Unknown",
      value: summary.total - summary.up - summary.down,
      note: "Awaiting first poll",
      mark: "◷",
      color: "text-[#866824]",
      tone: "bg-[#f3ecd8]",
    },
  ];
  return (
    <div className="space-y-8">
      <Reveal>
        <header className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.2em] text-[#71875d]">
              Operations / overview
            </p>
            <h1 className="mt-2 text-4xl font-semibold tracking-tight text-[#20251e]">
              Network overview
            </h1>
            <p className="mt-2 text-sm text-[#6e7268]">
              Syslog events and SNMP device health, together.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-[#d6ddcc] bg-[#e6eddf] px-4 py-2 text-xs text-[#527345]">
            <span className="h-2 w-2 rounded-full bg-[#71875d]" /> Monitoring workspace
          </div>
        </header>
      </Reveal>
      {!data ? (
        <Reveal>
          <p className="mt-8 rounded-3xl border border-[#e6d8b5] bg-[#f3ecd8] p-5 text-[#866824]">
            Monitoring data is unavailable. Check database connectivity and migrations.
          </p>
        </Reveal>
      ) : (
        <>
          <section aria-label="Fleet summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {metrics.map((metric, index) => (
              <Reveal key={metric.label} delay={index * 0.07}>
                <article className="group relative overflow-hidden rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-5 shadow-[0_18px_48px_rgb(41_45_32_/_7%)] transition duration-300 hover:-translate-y-1 hover:border-[#c7d2bb] hover:shadow-[0_24px_55px_rgb(41_45_32_/_12%)]">
                  <div
                    className={`absolute -right-5 -top-8 h-28 w-28 rounded-full ${metric.tone} opacity-50 blur-2xl transition duration-300 group-hover:scale-125`}
                  />
                  <div className="relative flex items-start justify-between">
                    <div>
                      <p className="text-sm text-[#6e7268]">{metric.label}</p>
                      <p className="mt-4 text-4xl font-semibold tracking-tight text-[#20251e]">
                        {metric.value}
                      </p>
                      <p className="mt-2 text-xs text-[#85877d]">{metric.note}</p>
                    </div>
                    <span
                      className={`flex h-10 w-10 items-center justify-center rounded-full ${metric.tone} text-xl ${metric.color}`}
                    >
                      {metric.mark}
                    </span>
                  </div>
                </article>
              </Reveal>
            ))}
          </section>
          <div className="grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
            <Reveal delay={0.12}>
              <section className="h-full rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-5 shadow-[0_18px_48px_rgb(41_45_32_/_7%)] sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[.16em] text-[#85877d]">
                      Live inventory
                    </p>
                    <h2 className="mt-1 text-lg font-semibold text-[#20251e]">Devices</h2>
                  </div>
                  <Link
                    className="rounded-full px-3 py-2 text-sm text-[#71875d] transition hover:bg-[#e9eee3] hover:text-[#414b39] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
                    href="/dashboard/devices"
                  >
                    View inventory ↗
                  </Link>
                </div>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[580px] text-left text-sm">
                    <thead className="text-[11px] uppercase tracking-wider text-[#85877d]">
                      <tr>
                        <th className="py-3">Device</th>
                        <th>Address</th>
                        <th>Type</th>
                        <th>Status</th>
                        <th>Last poll</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.devices.map((device) => (
                        <tr
                          key={device.id}
                          className="border-t border-[#e4e3da] transition-colors hover:bg-[#f7f7f0]"
                        >
                          <td className="py-4 font-medium text-[#20251e]">{device.name}</td>
                          <td className="font-mono text-xs text-[#52574d]">{device.ip_address}</td>
                          <td className="text-[#52574d]">{device.device_type}</td>
                          <td>
                            <span
                              className={`rounded-full px-2.5 py-1 text-xs capitalize ${device.status === "up" ? "bg-[#e6eddf] text-[#527345]" : device.status === "down" ? "bg-[#f4e7e2] text-[#a65345]" : "bg-[#f3ecd8] text-[#866824]"}`}
                            >
                              {device.status}
                            </span>
                          </td>
                          <td className="text-xs text-[#6e7268]">
                            {device.last_poll_at
                              ? new Date(device.last_poll_at).toLocaleString()
                              : "Never"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!data.devices.length ? (
                    <div className="py-9 text-center">
                      <p className="text-sm text-[#52574d]">No devices registered yet.</p>
                      <Link
                        href="/dashboard/devices/new"
                        className="mt-2 inline-flex rounded-full px-3 py-2 text-sm text-[#71875d] transition hover:bg-[#e9eee3] focus-visible:outline-2 focus-visible:outline-[#71875d]"
                      >
                        Register your first device ↗
                      </Link>
                    </div>
                  ) : null}
                </div>
              </section>
            </Reveal>
            <Reveal delay={0.2}>
              <section className="h-full rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-5 shadow-[0_18px_48px_rgb(41_45_32_/_7%)] sm:p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-[.16em] text-[#85877d]">
                      Latest messages
                    </p>
                    <h2 className="mt-1 text-lg font-semibold text-[#20251e]">Syslog events</h2>
                  </div>
                  <Link
                    className="rounded-full px-3 py-2 text-sm text-[#71875d] transition hover:bg-[#e9eee3] hover:text-[#414b39] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
                    href="/dashboard/logs"
                  >
                    View all ↗
                  </Link>
                </div>
                <div className="mt-4 space-y-1">
                  {data.logs.map((log) => (
                    <article
                      key={log.id}
                      className="border-t border-[#e4e3da] py-3 transition-colors hover:bg-[#f7f7f0]"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="rounded-full bg-[#f4e7e2] px-2.5 py-1 text-[11px] font-semibold text-[#a65345]">
                          {severityNames[log.severity ?? -1] ?? "Unknown"}
                        </span>
                        <time className="text-[11px] text-[#85877d]">
                          {new Date(log.received_at).toLocaleString()}
                        </time>
                      </div>
                      <p className="mt-2 break-all font-mono text-[11px] text-[#6e7268]">
                        {log.source_ip}
                      </p>
                      <p className="mt-1 line-clamp-3 text-sm leading-5 text-[#52574d]">
                        {log.message}
                      </p>
                    </article>
                  ))}
                  {!data.logs.length ? (
                    <p className="py-9 text-center text-sm text-[#6e7268]">
                      No syslog events received. Configure a device to send events to collector UDP
                      5514.
                    </p>
                  ) : null}
                </div>
              </section>
            </Reveal>
          </div>
        </>
      )}
    </div>
  );
}
