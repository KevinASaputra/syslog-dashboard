import { can } from "@syslog/core/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Reveal } from "@/components/ui/reveal";
import { getDeviceDetails } from "@/features/devices/queries";
import { isDeviceId } from "@/features/devices/settings";
import { requirePermission } from "@/lib/auth/require-permission";

const timestamp = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "Asia/Jakarta",
});
const decimal = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const reachabilityLabels: Record<string, string> = { up: "Online", down: "Offline" };
const operationalStatuses = [
  "Unknown",
  "Up",
  "Down",
  "Testing",
  "Unknown",
  "Dormant",
  "Not present",
  "Lower-layer down",
];

function formatTimestamp(value: Date): string {
  return `${timestamp.format(value)} WIB`;
}

function formatUptime(ticks: string | null | undefined): string {
  if (ticks == null) return "—";
  const seconds = Math.floor(Number(ticks) / 100);
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor(seconds / 3600) % 24;
  const minutes = Math.floor(seconds / 60) % 60;
  return [days && `${days}d`, hours && `${hours}h`, `${minutes}m`, `${seconds % 60}s`]
    .filter(Boolean)
    .join(" ");
}

function formatBytes(value: string): string {
  let bytes = Number(value);
  for (const unit of ["B", "KiB", "MiB", "GiB", "TiB", "PiB"]) {
    if (bytes < 1024 || unit === "PiB") return `${decimal.format(bytes)} ${unit}`;
    bytes /= 1024;
  }
  return value;
}

function formatPercent(used: string | null, total: string | null): string {
  return used !== null && total !== null && Number(total) > 0
    ? `${decimal.format((Number(used) / Number(total)) * 100)}%`
    : "—";
}

function formatBandwidth(bytesPerSecond: number | null): string {
  return bytesPerSecond === null ? "—" : decimal.format(bytesPerSecond * 8);
}

function interfaceStatus(up: boolean | null): string {
  if (up === null) return "Unknown";
  return up ? "Up" : "Down";
}

export default async function DeviceDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("devices:read");
  const { id } = await params;
  if (!isDeviceId(id)) notFound();
  const { device, interfaces, system, events } = await getDeviceDetails(id);
  if (!device) notFound();
  const latest = system[0];
  const disks = latest?.disks ?? [];
  return (
    <section>
      <Link
        className="inline-flex rounded-full px-4 py-2 text-sm text-[#52574d] transition hover:bg-[#e9e9df] hover:text-[#20251e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
        href="/dashboard/devices"
      >
        ← Devices
      </Link>
      <Reveal>
        <header className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#71875d]">
            Device details
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-semibold text-[#20251e]">{device.name}</h1>
            {can(user.role, "devices:write") ? (
              <Link
                className="inline-flex min-h-11 items-center rounded-full border border-[#d8d9cf] px-5 text-sm font-medium text-[#52574d] transition hover:bg-[#e9e9df] focus-visible:outline-2 focus-visible:outline-[#71875d]"
                href={`/dashboard/devices/${id}/edit`}
              >
                Edit device
              </Link>
            ) : null}
          </div>
          <p className="mt-2 font-mono text-sm text-[#6e7268]">
            {device.ip_address}
            {device.hostname ? ` · ${device.hostname}` : ""}
          </p>
          {device.sys_description ? (
            <p className="mt-2 wrap-break-word whitespace-pre-line text-sm text-[#6e7268]">
              {device.sys_description}
            </p>
          ) : null}
        </header>
      </Reveal>
      <section aria-label="Device status" className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          [
            device.snmp_version === "v2c" ? "SNMPv2c status" : "SNMPv3 status",
            device.snmp_enabled ? (reachabilityLabels[device.status] ?? "Unknown") : "Disabled",
          ],
          ["Type", device.device_type.replaceAll("_", " ")],
          [
            "Vendor / model",
            [device.vendor, device.model].filter(Boolean).join(" · ") || "Unknown",
          ],
          ["Last SNMP poll", device.last_poll_at ? formatTimestamp(device.last_poll_at) : "Never"],
        ].map(([label, value], index) => (
          <Reveal key={label} delay={index * 0.06}>
            <article className="rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-5 shadow-[0_18px_48px_rgb(41_45_32_/_7%)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_22px_48px_rgb(41_45_32_/_10%)]">
              <p className="text-sm text-[#6e7268]">{label}</p>
              <p className="mt-3 text-lg font-semibold text-[#20251e]">{value}</p>
            </article>
          </Reveal>
        ))}
      </section>
      <Reveal delay={0.08}>
        <section className="mt-6 rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-5 shadow-[0_18px_48px_rgb(41_45_32_/_7%)]">
          <h2 className="text-lg font-semibold text-[#20251e]">System resources</h2>
          {latest ? (
            <>
              <p className="mt-2 text-sm text-[#6e7268]">
                <time dateTime={latest.sampled_at.toISOString()}>
                  {formatTimestamp(latest.sampled_at)}
                </time>
                {latest.partial ? " · Partial poll" : ""}
              </p>
              <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-[#6e7268]">CPU usage</dt>
                  <dd className="mt-1 font-semibold">
                    {latest.cpu_percent === null ? "—" : `${decimal.format(latest.cpu_percent)}%`}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#6e7268]">RAM used</dt>
                  <dd className="mt-1 font-semibold">
                    {latest.memory_used_bytes !== null && latest.memory_total_bytes !== null
                      ? `${formatBytes(latest.memory_used_bytes)} / ${formatBytes(latest.memory_total_bytes)}`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#6e7268]">
                    {latest.host_uptime_ticks === null ? "SNMP agent uptime" : "Host uptime"}
                  </dt>
                  <dd className="mt-1 font-semibold">
                    {formatUptime(latest.host_uptime_ticks ?? latest.uptime_ticks)}
                  </dd>
                </div>
              </dl>
              {disks.length ? (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full min-w-[460px] text-left text-sm">
                    <caption className="pb-2 text-left font-semibold">Disk usage</caption>
                    <thead className="text-xs uppercase text-[#85877d]">
                      <tr>
                        <th className="py-2">Volume</th>
                        <th>Used</th>
                        <th>Capacity</th>
                        <th>Usage</th>
                      </tr>
                    </thead>
                    <tbody>
                      {disks.map((disk) => (
                        <tr key={disk.index} className="border-t border-[#e4e3da]">
                          <td className="py-2">{disk.name ?? `Volume ${disk.index}`}</td>
                          <td>{formatBytes(disk.usedBytes)}</td>
                          <td>{formatBytes(disk.totalBytes)}</td>
                          <td>{formatPercent(disk.usedBytes, disk.totalBytes)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-4 text-sm text-[#6e7268]">Disk metrics unavailable.</p>
              )}
            </>
          ) : (
            <p className="py-5 text-sm text-[#6e7268]">No system samples collected yet.</p>
          )}
        </section>
      </Reveal>
      <Reveal delay={0.12}>
        <section className="mt-6 overflow-x-auto rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-5 shadow-[0_18px_48px_rgb(41_45_32_/_7%)]">
          <h2 className="text-lg font-semibold text-[#20251e]">Interfaces and traffic</h2>
          <table className="mt-4 w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs uppercase text-[#85877d]">
              <tr>
                <th className="py-3">Interface</th>
                <th>Admin</th>
                <th>Operational</th>
                <th>In octets</th>
                <th>Out octets</th>
                <th>In bit/s</th>
                <th>Out bit/s</th>
              </tr>
            </thead>
            <tbody>
              {interfaces.map((item) => (
                <tr
                  key={item.id}
                  className="border-t border-[#e4e3da] transition-colors hover:bg-[#f7f7f0]"
                >
                  <td className="py-4">
                    <span className="font-medium text-[#20251e]">
                      {item.name ?? `Interface ${item.if_index}`}
                    </span>
                    {item.description && item.description !== item.name ? (
                      <span className="mt-1 block text-xs text-[#6e7268]">{item.description}</span>
                    ) : null}
                    {item.sampled_at ? (
                      <time
                        className="mt-1 block whitespace-nowrap text-xs text-[#6e7268]"
                        dateTime={item.sampled_at.toISOString()}
                      >
                        {formatTimestamp(item.sampled_at)}
                      </time>
                    ) : null}
                  </td>
                  <td className="capitalize text-[#52574d]">{interfaceStatus(item.admin_up)}</td>
                  <td className="capitalize text-[#52574d]">
                    {item.oper_status === null
                      ? interfaceStatus(item.oper_up)
                      : (operationalStatuses[Number(item.oper_status)] ?? "Unknown")}
                  </td>
                  <td className="font-mono text-[#52574d]">{item.in_octets ?? "—"}</td>
                  <td className="font-mono text-[#52574d]">{item.out_octets ?? "—"}</td>
                  <td className="font-mono text-[#52574d]">
                    {formatBandwidth(item.in_bytes_per_second)}
                  </td>
                  <td className="font-mono text-[#52574d]">
                    {formatBandwidth(item.out_bytes_per_second)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!interfaces.length ? (
            <p className="py-8 text-center text-[#6e7268]">No interface samples collected yet.</p>
          ) : null}
        </section>
      </Reveal>
      {system.length ? (
        <Reveal delay={0.16}>
          <section className="mt-6 overflow-x-auto rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-5 shadow-[0_18px_48px_rgb(41_45_32_/_7%)]">
            <h2 className="text-lg font-semibold text-[#20251e]">System history</h2>
            <table className="mt-4 w-full min-w-[580px] text-left text-sm">
              <thead className="text-xs uppercase text-[#85877d]">
                <tr>
                  <th className="py-3">Sample time</th>
                  <th>CPU</th>
                  <th>RAM</th>
                  <th>Uptime</th>
                  <th>Disks</th>
                </tr>
              </thead>
              <tbody>
                {system.map((sample) => (
                  <tr key={sample.id} className="border-t border-[#e4e3da] align-top">
                    <td className="py-3">
                      <time dateTime={sample.sampled_at.toISOString()}>
                        {formatTimestamp(sample.sampled_at)}
                      </time>
                      {sample.partial ? <span className="block text-xs">Partial poll</span> : null}
                    </td>
                    <td className="py-3">
                      {sample.cpu_percent === null ? "—" : `${decimal.format(sample.cpu_percent)}%`}
                    </td>
                    <td className="py-3">
                      {formatPercent(sample.memory_used_bytes, sample.memory_total_bytes)}
                    </td>
                    <td className="py-3">
                      {formatUptime(sample.host_uptime_ticks ?? sample.uptime_ticks)}
                    </td>
                    <td className="py-3">
                      {sample.disks?.length ? (
                        <details>
                          <summary className="cursor-pointer">
                            {sample.disks.length} volumes
                          </summary>
                          <ul className="mt-1 space-y-1 text-xs">
                            {sample.disks.map((disk) => (
                              <li key={disk.index}>
                                {disk.name ?? `Volume ${disk.index}`} ·{" "}
                                {formatBytes(disk.usedBytes)}
                                {" / "}
                                {formatBytes(disk.totalBytes)}
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </Reveal>
      ) : null}
      <Reveal delay={0.2}>
        <section className="mt-6 rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-5 shadow-[0_18px_48px_rgb(41_45_32_/_7%)]">
          <h2 className="text-lg font-semibold text-[#20251e]">Reachability history</h2>
          <div className="mt-4 divide-y divide-[#e4e3da]">
            {events.map((event) => (
              <article key={event.id} className="flex flex-wrap justify-between gap-3 py-3 text-sm">
                <span className="text-[#363b33]">
                  {event.previous_status ?? "New"} → {event.current_status}
                </span>
                <time className="text-[#6e7268]" dateTime={event.occurred_at.toISOString()}>
                  {formatTimestamp(event.occurred_at)}
                </time>
              </article>
            ))}
          </div>
          {!events.length ? (
            <p className="py-6 text-center text-[#6e7268]">No reachability changes recorded.</p>
          ) : null}
        </section>
      </Reveal>
    </section>
  );
}
