import { can } from "@syslog/core/auth";
import { notFound, redirect } from "next/navigation";
import { getDeviceSettings } from "@/features/devices/queries";
import { isDeviceId } from "@/features/devices/settings";
import { requireUser } from "@/lib/auth/require-permission";
import { updateDevice } from "../../actions";
import { DeviceForm } from "../../device-form";

export default async function EditDevicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string | string[]; version?: string | string[] }>;
}) {
  const user = await requireUser();
  if (!can(user.role, "devices:write")) redirect("/dashboard/devices");
  const { id } = await params;
  if (!isDeviceId(id)) notFound();
  const [settings, { error, version }] = await Promise.all([getDeviceSettings(id), searchParams]);
  if (!settings) notFound();
  return (
    <DeviceForm
      action={updateDevice.bind(null, id)}
      cancelHref={`/dashboard/devices/${id}`}
      error={error}
      settings={settings}
      version={version === "v2c" || version === "v3" ? version : settings.snmp_version}
    />
  );
}
