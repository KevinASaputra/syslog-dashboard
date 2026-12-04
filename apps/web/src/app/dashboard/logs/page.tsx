import Link from "next/link";
import { Reveal } from "@/components/ui/reveal";
import { listLogs } from "@/features/logs/queries";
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
const control =
  "min-h-11 rounded-xl border border-[#d8d9cf] bg-[#fffef8] px-4 py-2.5 text-sm text-[#20251e] placeholder:text-[#85877d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]";

export default async function LogsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("logs:read");
  const raw = await searchParams;
  const params = new URLSearchParams(
    Object.entries(raw).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, Array.isArray(value) ? value[0] : value]],
    ),
  );
  const page = await listLogs(params);
  const link = (direction?: "older" | "newer", cursor?: string) => {
    const filters = new URLSearchParams(params);
    for (const key of ["older", "newer", "page"]) filters.delete(key);
    if (direction && cursor) filters.set(direction, cursor);
    const query = filters.toString();
    return query ? `/dashboard/logs?${query}` : "/dashboard/logs";
  };
  return (
    <section>
      <Reveal>
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#71875d]">
            Event history
          </p>
          <h1 className="mt-2 text-3xl font-semibold text-[#20251e]">Syslog events</h1>
        </header>
      </Reveal>
      <Reveal delay={0.08}>
        <form className="mt-6 flex flex-wrap gap-3" action="/dashboard/logs">
          {params.has("pageSize") ? (
            <input type="hidden" name="pageSize" value={params.get("pageSize") ?? ""} />
          ) : null}
          <input
            className={`${control} max-w-xs`}
            name="source"
            placeholder="Source IP or hostname"
            defaultValue={params.get("source") ?? ""}
          />
          <select
            className={`${control} max-w-[12rem]`}
            name="severity"
            defaultValue={params.get("severity") ?? ""}
          >
            <option value="">All severities</option>
            {severityNames.map((label, index) => (
              <option key={label} value={index}>
                {label}
              </option>
            ))}
          </select>
          <button
            className="min-h-11 rounded-full bg-[#20251e] px-5 text-sm font-medium text-white transition duration-200 hover:-translate-y-0.5 hover:bg-[#414b39] active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
            type="submit"
          >
            Filter
          </button>
        </form>
      </Reveal>
      <Reveal delay={0.14}>
        <div className="mt-5 divide-y divide-[#e4e3da] rounded-3xl border border-[#deded3] bg-[#fffef8]/90 px-5 shadow-[0_18px_48px_rgb(41_45_32_/_7%)]">
          {page.items.map((log) => (
            <article key={log.id} className="py-4 transition-colors hover:bg-[#f7f7f0]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="rounded-full bg-[#f4e7e2] px-2.5 py-1 text-xs font-medium text-[#a65345]">
                    {severityNames[log.severity ?? -1] ?? "Unknown"}
                  </span>
                  <span className="font-mono text-xs text-[#52574d]">{log.source_ip}</span>
                  {log.hostname ? (
                    <span className="text-xs text-[#6e7268]">{log.hostname}</span>
                  ) : null}
                </div>
                <time className="text-xs text-[#85877d]">
                  {new Date(log.received_at).toLocaleString()}
                </time>
              </div>
              {log.application ? (
                <p className="mt-2 text-xs text-[#71875d]">{log.application}</p>
              ) : null}
              <p className="mt-2 break-all text-sm text-[#363b33]">{log.message}</p>
            </article>
          ))}
          {!page.items.length ? (
            <p className="py-8 text-center text-[#6e7268]">No events match these filters.</p>
          ) : null}
          {page.hasCursor || page.older ? (
            <nav aria-label="Syslog pagination" className="flex flex-wrap gap-3 py-4">
              {page.hasCursor ? (
                <Link className={control} href={link()}>
                  Newest
                </Link>
              ) : null}
              {page.newer ? (
                <Link className={control} href={link("newer", page.newer)}>
                  Newer
                </Link>
              ) : null}
              {page.older ? (
                <Link className={control} href={link("older", page.older)}>
                  Older
                </Link>
              ) : null}
            </nav>
          ) : null}
        </div>
      </Reveal>
    </section>
  );
}
