"use client";

import { useState } from "react";
import type { SnmpVersion } from "@/features/devices/settings";

export function SnmpCredentialsFields({
  inputClass,
  defaultVersion,
  stored,
}: {
  inputClass: string;
  defaultVersion: SnmpVersion;
  stored?:
    | {
        version: SnmpVersion;
        username: string | null;
        security: string | null;
        authProtocol: string | null;
        hasCommunity: boolean;
        hasAuthSecret: boolean;
        hasPrivacySecret: boolean;
      }
    | undefined;
}) {
  const [version, setVersion] = useState(defaultVersion);
  const existing = stored?.version === version ? stored : undefined;
  return (
    <>
      <label className="text-sm text-[#52574d]">
        SNMP version
        <select
          className={inputClass}
          name="snmpVersion"
          value={version}
          onChange={(event) => setVersion(event.target.value === "v3" ? "v3" : "v2c")}
        >
          <option value="v2c">SNMPv2c</option>
          <option value="v3">SNMPv3</option>
        </select>
      </label>
      {version === "v2c" ? (
        <>
          <label className="text-sm text-[#52574d]">
            Read-only community string
            <input
              className={inputClass}
              name="community"
              type="password"
              maxLength={255}
              autoComplete="new-password"
              aria-describedby="community-network-note"
              placeholder={
                existing?.hasCommunity ? "Leave blank to keep saved community" : undefined
              }
            />
            <span id="community-network-note" className="mt-2 block text-xs text-[#6e7268]">
              SNMPv2c sends the community string unencrypted. Keep polling on an isolated management
              network.
            </span>
          </label>
          <label className="flex items-start gap-3 text-sm text-[#52574d] sm:col-span-2">
            <input className="mt-1 accent-[#71875d]" name="readOnlyCommunity" type="checkbox" />
            <span>
              {existing?.hasCommunity
                ? "Confirm read-only access when entering a new community."
                : "I confirm this community is configured as read-only on the device."}
            </span>
          </label>
        </>
      ) : (
        <>
          <label className="text-sm text-[#52574d]">
            Security username
            <input
              className={inputClass}
              name="snmpUsername"
              defaultValue={existing?.username ?? ""}
              maxLength={150}
              autoComplete="off"
            />
          </label>
          <label className="text-sm text-[#52574d]">
            Security level
            <select
              className={inputClass}
              name="securityLevel"
              defaultValue={existing?.security ?? "authPriv"}
            >
              <option value="authPriv">Authentication + privacy</option>
              <option value="authNoPriv">Authentication only</option>
            </select>
          </label>
          <label className="text-sm text-[#52574d]">
            Authentication protocol
            <select
              className={inputClass}
              name="authProtocol"
              defaultValue={existing?.authProtocol ?? "sha256"}
            >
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
              placeholder={existing?.hasAuthSecret ? "Leave blank to keep saved secret" : undefined}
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
              placeholder={
                existing?.hasPrivacySecret ? "Leave blank to keep saved secret" : undefined
              }
            />
          </label>
        </>
      )}
    </>
  );
}
