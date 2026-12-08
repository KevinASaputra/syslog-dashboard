import { can } from "@syslog/core/auth";
import Link from "next/link";
import { requirePermission } from "@/lib/auth/require-permission";
import { createDevice } from "../actions";
import { DeviceForm } from "../device-form";

export default async function NewDevicePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const user = await requirePermission("devices:read");
  if (!can(user.role, "devices:write"))
    return (
      <section className="rounded-3xl border border-[#deded3] bg-[#fffef8] p-6">
        <h1 className="text-xl font-semibold text-[#20251e]">
          Device registration requires operator access.
        </h1>
        <Link
          className="mt-4 inline-flex rounded-full px-4 py-2 text-sm text-[#71875d] transition hover:bg-[#e9eee3] focus-visible:outline-2 focus-visible:outline-[#71875d]"
          href="/dashboard/devices"
        >
          Back to devices
        </Link>
      </section>
    );
  const { error } = await searchParams;
  return <DeviceForm action={createDevice} cancelHref="/dashboard/devices" error={error} />;
}
