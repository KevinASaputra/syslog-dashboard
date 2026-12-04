import { can } from "@syslog/core/auth";
import Link from "next/link";
import { Reveal } from "@/components/ui/reveal";
import { requirePermission } from "@/lib/auth/require-permission";
import { createDevice } from "../actions";

const inputClass =
  "mt-2 block min-h-11 w-full rounded-xl border border-[#d8d9cf] bg-[#fffef8] px-4 py-2.5 text-sm text-[#20251e] placeholder:text-[#85877d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]";

const registrationErrors = new Map([
  ["address", "Device name and valid IP address are required."],
  ["type", "Invalid device type."],
  ["interval", "Polling interval must be 15–3600 seconds."],
  ["snmp-host", "SNMP host must be an IP address or DNS name."],
  ["snmp-port", "SNMP UDP port must be between 1 and 65535."],
  ["snmp-credentials", "Valid SNMPv3 username, authentication protocol, and secrets are required."],
  ["duplicate", "A device with this IP address is already registered."],
  ["save", "Device registration could not be saved."],
]);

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
  const errorMessage = typeof error === "string" ? registrationErrors.get(error) : undefined;
  return (
    <section className="mx-auto max-w-4xl">
      <Reveal>
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#71875d]">
            Device inventory
          </p>
          <h1 className="mt-2 text-3xl font-semibold text-[#20251e]">Register a device</h1>
          <p className="mt-2 text-sm text-[#6e7268]">
            Add the device, then confirm network reachability before its first poll.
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
          action={createDevice}
          className="mt-6 grid gap-5 rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-6 shadow-[0_18px_48px_rgb(41_45_32_/_7%)] sm:grid-cols-2"
        >
          <label className="text-sm text-[#52574d]">
            Device name
            <input className={inputClass} name="name" required maxLength={150} />
          </label>
          <label className="text-sm text-[#52574d]">
            IP address
            <input
              className={inputClass}
              name="ipAddress"
              required
              maxLength={45}
              placeholder="192.0.2.10"
            />
          </label>
          <label className="text-sm text-[#52574d]">
            Hostname (optional)
            <input className={inputClass} name="hostname" maxLength={255} />
          </label>
          <label className="text-sm text-[#52574d]">
            Device type
            <select className={inputClass} name="deviceType" defaultValue="unknown">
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
              defaultValue={60}
              required
            />
          </label>
          <label className="flex items-center gap-3 self-end pb-3 text-sm text-[#52574d]">
            <input name="snmpEnabled" type="checkbox" defaultChecked className="accent-[#71875d]" />
            Enable SNMPv3 polling
          </label>
          <fieldset className="rounded-2xl border border-[#deded3] p-5 sm:col-span-2">
            <legend className="px-2 text-sm font-semibold text-[#71875d]">
              SNMPv3 authentication (authPriv recommended)
            </legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm text-[#52574d]">
                SNMP host (optional)
                <input
                  className={inputClass}
                  name="snmpHost"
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
                  defaultValue={161}
                />
              </label>
              <label className="text-sm text-[#52574d]">
                Security username
                <input
                  className={inputClass}
                  name="snmpUsername"
                  maxLength={150}
                  autoComplete="off"
                />
              </label>
              <label className="text-sm text-[#52574d]">
                Security level
                <select className={inputClass} name="securityLevel" defaultValue="authPriv">
                  <option value="authPriv">Authentication + privacy</option>
                  <option value="authNoPriv">Authentication only</option>
                </select>
              </label>
              <label className="text-sm text-[#52574d]">
                Authentication protocol
                <select className={inputClass} name="authProtocol" defaultValue="sha256">
                  <option value="sha">SHA-1</option>
                  <option value="sha256">SHA-256</option>
                  <option value="sha384">SHA-384</option>
                  <option value="sha512">SHA-512</option>
                </select>
              </label>
              <label className="text-sm text-[#52574d]">
                Authentication secret
                <input
                  className={inputClass}
                  name="authSecret"
                  type="password"
                  minLength={8}
                  maxLength={1024}
                  autoComplete="new-password"
                />
              </label>
              <label className="text-sm text-[#52574d]">
                Privacy protocol
                <select className={inputClass} name="privacyProtocol" defaultValue="aes">
                  <option value="aes">AES</option>
                </select>
              </label>
              <label className="text-sm text-[#52574d]">
                Privacy secret
                <input
                  className={inputClass}
                  name="privacySecret"
                  type="password"
                  minLength={8}
                  maxLength={1024}
                  autoComplete="new-password"
                />
              </label>
            </div>
            <p className="mt-4 text-xs leading-5 text-[#6e7268]">
              Use read-only SNMP credentials. Credentials are encrypted before storage and never
              returned to the browser.
            </p>
          </fieldset>
          <aside className="rounded-2xl border border-[#d6ddcc] bg-[#f2f5ee] p-5 text-sm leading-6 text-[#52574d] sm:col-span-2">
            <h2 className="font-semibold text-[#20251e]">Check connectivity</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>
                When poller and device share a LAN, allow poller-to-device SNMP traffic on UDP 161.
                Permit poller source address in the device SNMP agent ACL.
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
          <div className="flex gap-3 sm:col-span-2">
            <button
              className="min-h-11 rounded-full bg-[#20251e] px-6 text-sm font-medium text-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:bg-[#414b39] hover:shadow-md active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
              type="submit"
            >
              Save device
            </button>
            <Link
              className="inline-flex min-h-11 items-center rounded-full px-4 text-sm text-[#64695f] transition hover:bg-[#e9e9df] hover:text-[#20251e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
              href="/dashboard/devices"
            >
              Cancel
            </Link>
          </div>
        </form>
      </Reveal>
    </section>
  );
}
