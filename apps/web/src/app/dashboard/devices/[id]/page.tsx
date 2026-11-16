import Link from "next/link";
import { notFound } from "next/navigation";
import { Reveal } from "@/components/ui/reveal";
import { requirePermission } from "@/lib/auth/require-permission";
import { getPool } from "@/lib/db";

interface Device {
  id: string;
  name: string;
  hostname: string | null;
  ip_address: string;
  device_type: string;
  status: string;
  vendor: string | null;
  model: string | null;
  last_poll_at: string | null;
}
interface InterfaceRow {
  id: string;
  if_index: string;
  name: string | null;
  description: string | null;
  admin_up: boolean | null;
  oper_up: boolean | null;
  sampled_at: string | null;
  in_octets: string | null;
  out_octets: string | null;
  in_rate: string | null;
  out_rate: string | null;
}

export default async function DeviceDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("devices:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const pool = getPool();
  const [deviceResult, interfacesResult, eventsResult] = await Promise.all([
    pool.query(
      "SELECT id,name,hostname,ip_address,device_type,status,vendor,model,last_poll_at FROM devices WHERE id=$1",
      [id],
    ),
    pool.query(
      `WITH samples AS (
      SELECT interface_id, sampled_at, in_octets, out_octets,
        lag(sampled_at) OVER (PARTITION BY interface_id ORDER BY sampled_at ASC) AS previous_at,
        lag(in_octets) OVER (PARTITION BY interface_id ORDER BY sampled_at ASC) AS previous_in,
        lag(out_octets) OVER (PARTITION BY interface_id ORDER BY sampled_at ASC) AS previous_out,
        row_number() OVER (PARTITION BY interface_id ORDER BY sampled_at DESC) AS position
      FROM poll_samples WHERE device_id=$1 AND interface_id IS NOT NULL
    )
    SELECT i.id,i.if_index::text,i.name,i.description,i.admin_up,i.oper_up,s.sampled_at,
      s.in_octets::text,s.out_octets::text,
      CASE WHEN s.previous_at < s.sampled_at AND s.previous_in <= s.in_octets THEN round((s.in_octets-s.previous_in)/extract(epoch FROM (s.sampled_at-s.previous_at)),2)::text END AS in_rate,
      CASE WHEN s.previous_at < s.sampled_at AND s.previous_out <= s.out_octets THEN round((s.out_octets-s.previous_out)/extract(epoch FROM (s.sampled_at-s.previous_at)),2)::text END AS out_rate
    FROM interfaces i LEFT JOIN samples s ON s.interface_id=i.id AND s.position=1 WHERE i.device_id=$1 ORDER BY i.if_index`,
      [id],
    ),
    pool.query(
      "SELECT id,previous_status,current_status,occurred_at FROM device_events WHERE device_id=$1 ORDER BY occurred_at DESC,id DESC LIMIT 20",
      [id],
    ),
  ]);
  const device = deviceResult.rows[0] as Device | undefined;
  if (!device) notFound();
  const interfaces = interfacesResult.rows as InterfaceRow[];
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
          <h1 className="mt-2 text-3xl font-semibold text-[#20251e]">{device.name}</h1>
          <p className="mt-2 font-mono text-sm text-[#6e7268]">
            {device.ip_address}
            {device.hostname ? ` · ${device.hostname}` : ""}
          </p>
        </header>
      </Reveal>
      <section aria-label="Device status" className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Status", device.status],
          ["Type", device.device_type],
          [
            "Vendor / model",
            [device.vendor, device.model].filter(Boolean).join(" · ") || "Unknown",
          ],
          [
            "Last SNMP poll",
            device.last_poll_at ? new Date(device.last_poll_at).toLocaleString() : "Never",
          ],
        ].map(([label, value], index) => (
          <Reveal key={label} delay={index * 0.06}>
            <article className="rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-5 shadow-[0_18px_48px_rgb(41_45_32_/_7%)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_22px_48px_rgb(41_45_32_/_10%)]">
              <p className="text-sm text-[#6e7268]">{label}</p>
              <p className="mt-3 text-lg font-semibold capitalize text-[#20251e]">{value}</p>
            </article>
          </Reveal>
        ))}
      </section>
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
                <th>In bytes/s</th>
                <th>Out bytes/s</th>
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
                    {item.description ? (
                      <span className="mt-1 block text-xs text-[#6e7268]">{item.description}</span>
                    ) : null}
                  </td>
                  <td className="capitalize text-[#52574d]">
                    {item.admin_up === null ? "Unknown" : item.admin_up ? "Up" : "Down"}
                  </td>
                  <td className="capitalize text-[#52574d]">
                    {item.oper_up === null ? "Unknown" : item.oper_up ? "Up" : "Down"}
                  </td>
                  <td className="font-mono text-[#52574d]">{item.in_octets ?? "—"}</td>
                  <td className="font-mono text-[#52574d]">{item.in_rate ?? "—"}</td>
                  <td className="font-mono text-[#52574d]">{item.out_rate ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!interfaces.length ? (
            <p className="py-8 text-center text-[#6e7268]">No interface samples collected yet.</p>
          ) : null}
        </section>
      </Reveal>
      <Reveal delay={0.2}>
        <section className="mt-6 rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-5 shadow-[0_18px_48px_rgb(41_45_32_/_7%)]">
          <h2 className="text-lg font-semibold text-[#20251e]">Reachability history</h2>
          <div className="mt-4 divide-y divide-[#e4e3da]">
            {eventsResult.rows.map((event) => (
              <article key={event.id} className="flex flex-wrap justify-between gap-3 py-3 text-sm">
                <span className="text-[#363b33]">
                  {event.previous_status ?? "New"} → {event.current_status}
                </span>
                <time className="text-[#6e7268]">
                  {new Date(event.occurred_at).toLocaleString()}
                </time>
              </article>
            ))}
          </div>
          {!eventsResult.rows.length ? (
            <p className="py-6 text-center text-[#6e7268]">No reachability changes recorded.</p>
          ) : null}
        </section>
      </Reveal>
    </section>
  );
}
