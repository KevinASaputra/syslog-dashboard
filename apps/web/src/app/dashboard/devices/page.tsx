import { can } from "@syslog/core/auth";
import Link from "next/link";
import { Suspense } from "react";
import { Pagination } from "@/components/ui/pagination";
import { Reveal } from "@/components/ui/reveal";
import { listDevices } from "@/features/devices/queries";
import { requirePermission } from "@/lib/auth/require-permission";

export default async function DevicesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePermission("devices:read");
  const raw = await searchParams;
  const params = new URLSearchParams(
    Object.entries(raw).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, Array.isArray(value) ? value[0] : value]],
    ),
  );
  return (
    <Suspense
      fallback={
        <p
          role="status"
          className="rounded-3xl border border-[#deded3] bg-[#fffef8] p-6 text-sm text-[#52574d]"
        >
          Loading devices…
        </p>
      }
    >
      <DeviceInventory params={params} canRegister={can(user.role, "devices:write")} />
    </Suspense>
  );
}

async function DeviceInventory({
  params,
  canRegister,
}: {
  params: URLSearchParams;
  canRegister: boolean;
}) {
  const page = await listDevices(params);
  return (
    <section>
      <Reveal>
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#71875d]">
              Inventory
            </p>
            <h1 className="mt-2 text-3xl font-semibold text-[#20251e]">Devices</h1>
            <p className="mt-2 text-sm text-[#6e7268]">{page.total} registered network devices</p>
          </div>
          {canRegister ? (
            <Link
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#20251e] px-5 text-sm font-medium text-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:bg-[#414b39] hover:shadow-md active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
              href="/dashboard/devices/new"
            >
              Register device
            </Link>
          ) : null}
        </header>
      </Reveal>
      <Reveal delay={0.08}>
        <form className="mt-6 flex max-w-xl gap-3" action="/dashboard/devices">
          <input
            className="min-w-0 flex-1 rounded-xl border border-[#d8d9cf] bg-[#fffef8] px-4 py-3 text-sm text-[#20251e] placeholder:text-[#85877d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
            name="search"
            placeholder="Search name, hostname, or address"
            defaultValue={params.get("search") ?? ""}
          />
          <button
            className="min-h-11 rounded-full bg-[#20251e] px-5 text-sm font-medium text-white transition duration-200 hover:-translate-y-0.5 hover:bg-[#414b39] active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
            type="submit"
          >
            Search
          </button>
        </form>
      </Reveal>
      <Reveal delay={0.14}>
        <div className="mt-5 overflow-x-auto rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-5 shadow-[0_18px_48px_rgb(41_45_32_/_7%)]">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs uppercase text-[#85877d]">
              <tr>
                <th className="py-3">Device</th>
                <th>Address</th>
                <th>Type</th>
                <th>SNMP</th>
                <th>Status</th>
                <th>Last poll</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((device) => (
                <tr
                  key={device.id}
                  className="border-t border-[#e4e3da] transition-colors hover:bg-[#f7f7f0]"
                >
                  <td className="py-4 font-medium text-[#20251e]">
                    <Link
                      className="hover:underline focus-visible:outline-2 focus-visible:outline-[#71875d]"
                      href={`/dashboard/devices/${device.id}`}
                    >
                      {device.name}
                    </Link>
                  </td>
                  <td className="font-mono text-[#52574d]">{device.ip_address}</td>
                  <td className="text-[#52574d]">{device.device_type}</td>
                  <td className="text-[#52574d]">
                    {device.snmp_version === "v2c" ? "SNMPv2c" : "SNMPv3"}
                    {device.snmp_enabled ? null : (
                      <span className="block text-xs text-[#6e7268]">Disabled</span>
                    )}
                  </td>
                  <td>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs capitalize ${device.status === "up" ? "bg-[#e6eddf] text-[#527345]" : device.status === "down" ? "bg-[#f4e7e2] text-[#a65345]" : "bg-[#f3ecd8] text-[#866824]"}`}
                    >
                      {device.status}
                    </span>
                  </td>
                  <td className="text-[#6e7268]">
                    {device.last_poll_at ? new Date(device.last_poll_at).toLocaleString() : "Never"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!page.items.length ? (
            <p className="py-8 text-center text-[#6e7268]">No matching devices.</p>
          ) : null}
          <Pagination
            pathname="/dashboard/devices"
            page={page.page}
            pageCount={page.pageCount}
            params={params}
          />
        </div>
      </Reveal>
    </section>
  );
}
