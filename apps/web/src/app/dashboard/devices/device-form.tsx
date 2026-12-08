import Link from "next/link";
import { Reveal } from "@/components/ui/reveal";
import type { DeviceSettings, SnmpVersion } from "@/features/devices/settings";
import { SnmpCredentialsFields } from "./snmp-credentials-fields";

const inputClass =
  "mt-2 block min-h-11 w-full rounded-xl border border-[#d8d9cf] bg-[#fffef8] px-4 py-2.5 text-sm text-[#20251e] placeholder:text-[#85877d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]";

const formErrors = new Map([
  ["address", "Device name and valid IP address are required."],
  ["type", "Invalid device type."],
  ["interval", "Polling interval must be 15–3600 seconds."],
  ["snmp-host", "SNMP host must be an IP address or DNS name."],
  ["snmp-port", "SNMP UDP port must be between 1 and 65535."],
  ["snmp-version", "Select SNMPv2c or SNMPv3."],
  ["community", "Enter a read-only community string of up to 255 bytes."],
  ["community-access", "Confirm that the community is configured as read-only on the device."],
  ["snmp-credentials", "Valid SNMPv3 username, authentication protocol, and secrets are required."],
  ["duplicate", "A device with this IP address is already registered."],
  ["save", "Device settings could not be saved."],
  [
    "changed",
    "This device was updated since you opened the form. Review the settings and try again.",
  ],
]);

export function DeviceForm({
  action,
  cancelHref,
  error,
  settings,
  version,
}: {
  action: (formData: FormData) => Promise<void>;
  cancelHref: string;
  error: string | string[] | undefined;
  settings?: DeviceSettings;
  version?: SnmpVersion | undefined;
}) {
  const errorMessage = typeof error === "string" ? formErrors.get(error) : undefined;
  const selectedVersion =
    version ?? (error === "snmp-credentials" ? "v3" : (settings?.snmp_version ?? "v2c"));
  return (
    <section className="mx-auto max-w-4xl">
      <Reveal>
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#71875d]">
            Device inventory
          </p>
          <h1 className="mt-2 text-3xl font-semibold text-[#20251e]">
            {settings ? "Edit device" : "Register a device"}
          </h1>
          <p className="mt-2 text-sm text-[#6e7268]">
            {settings
              ? `Update monitoring settings for ${settings.name}.`
              : "Add the device, then confirm network reachability before its first poll."}
          </p>
        </header>
      </Reveal>
      {errorMessage ? (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-[#e4c8bf] bg-[#faf0ec] px-4 py-3 text-sm text-[#823d30]"
        >
          {errorMessage}
        </p>
      ) : null}
      <Reveal delay={0.08}>
        <form
          action={action}
          className="mt-6 grid gap-5 rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-6 shadow-[0_18px_48px_rgb(41_45_32_/_7%)] sm:grid-cols-2"
        >
          {settings ? <input type="hidden" name="revision" value={settings.revision} /> : null}
          <label className="text-sm text-[#52574d]">
            Device name
            <input
              className={inputClass}
              name="name"
              defaultValue={settings?.name}
              required
              maxLength={150}
            />
          </label>
          <label className="text-sm text-[#52574d]">
            IP address
            <input
              className={inputClass}
              name="ipAddress"
              defaultValue={settings?.ip_address}
              required
              maxLength={45}
              placeholder="192.0.2.10"
            />
          </label>
          <label className="text-sm text-[#52574d]">
            Hostname (optional)
            <input
              className={inputClass}
              name="hostname"
              defaultValue={settings?.hostname ?? ""}
              maxLength={255}
            />
          </label>
          <label className="text-sm text-[#52574d]">
            Device type
            <select
              className={inputClass}
              name="deviceType"
              defaultValue={settings?.device_type ?? "unknown"}
            >
              <option value="router">Router</option>
              <option value="switch">Switch</option>
              <option value="firewall">Firewall</option>
              <option value="windows_server">Windows server</option>
              <option value="linux_server">Linux server</option>
              <option value="unknown">Other</option>
            </select>
          </label>
          <label className="text-sm text-[#52574d]">
            Polling interval (seconds)
            <input
              className={inputClass}
              name="pollIntervalSeconds"
              type="number"
              min={15}
              max={3600}
              defaultValue={settings?.poll_interval_seconds ?? 60}
              required
            />
          </label>
          <label className="flex items-center gap-3 self-end pb-3 text-sm text-[#52574d]">
            <input
              name="snmpEnabled"
              type="checkbox"
              defaultChecked={settings?.snmp_enabled ?? true}
              className="accent-[#71875d]"
            />
            Enable SNMP polling
          </label>
          <fieldset className="rounded-2xl border border-[#deded3] p-5 sm:col-span-2">
            <legend className="px-2 text-sm font-semibold text-[#71875d]">
              SNMP polling configuration
            </legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm text-[#52574d]">
                SNMP host or IP (optional)
                <input
                  className={inputClass}
                  name="snmpHost"
                  defaultValue={settings?.snmp_host ?? ""}
                  maxLength={253}
                  placeholder="Uses device IP by default"
                />
              </label>
              <label className="text-sm text-[#52574d]">
                SNMP UDP port
                <input
                  className={inputClass}
                  name="snmpPort"
                  type="number"
                  min={1}
                  max={65535}
                  defaultValue={settings?.snmp_port ?? 161}
                />
              </label>
              <SnmpCredentialsFields
                inputClass={inputClass}
                defaultVersion={selectedVersion}
                stored={
                  settings
                    ? {
                        version: settings.snmp_version,
                        username: settings.snmp_username,
                        security: settings.snmp_security_level,
                        authProtocol: settings.snmp_auth_protocol,
                        hasCommunity: settings.has_community,
                        hasAuthSecret: settings.has_auth_secret,
                        hasPrivacySecret: settings.has_privacy_secret,
                      }
                    : undefined
                }
              />
            </div>
            <p className="mt-4 text-xs leading-5 text-[#6e7268]">
              Use read-only SNMP credentials. Credentials are encrypted before storage and never
              returned to the browser.
            </p>
          </fieldset>
          {!settings ? (
            <aside className="rounded-2xl border border-[#d6ddcc] bg-[#f2f5ee] p-5 text-sm leading-6 text-[#52574d] sm:col-span-2">
              <h2 className="font-semibold text-[#20251e]">Check connectivity</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>
                  When poller and device share a LAN, allow poller-to-device SNMP traffic on UDP
                  161. Permit poller source address in the device SNMP agent ACL.
                </li>
                <li>
                  Syslog uses a separate path: configure device-to-collector traffic on UDP 5514.
                </li>
                <li>
                  For a future VPS deployment, route private device traffic through WireGuard.
                  Restrict UDP 161 and 5514 to tunnel/private addresses; never expose SNMP to the
                  public internet.
                </li>
              </ul>
            </aside>
          ) : null}
          <div className="flex gap-3 sm:col-span-2">
            <button
              className="min-h-11 rounded-full bg-[#20251e] px-6 text-sm font-medium text-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:bg-[#414b39] hover:shadow-md active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
              type="submit"
            >
              {settings ? "Save changes" : "Save device"}
            </button>
            <Link
              className="inline-flex min-h-11 items-center rounded-full px-4 text-sm text-[#64695f] transition hover:bg-[#e9e9df] hover:text-[#20251e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
              href={cancelHref}
            >
              Cancel
            </Link>
          </div>
        </form>
      </Reveal>
    </section>
  );
}
