import { isIP } from "node:net";
import * as snmp from "net-snmp";
import { SnmpPollError } from "./requests.ts";

const authProtocols = ["sha", "sha256", "sha384", "sha512"] as const;

interface Endpoint {
  host: string;
  port?: number;
}

export interface SnmpV3DeviceConfig extends Endpoint {
  // Legacy callers supplied V3 credentials without a version discriminator.
  version?: "v3";
  username: string;
  securityLevel: "authNoPriv" | "authPriv";
  authProtocol: (typeof authProtocols)[number];
  authKey: string;
  privacyProtocol?: "aes";
  privacyKey?: string;
}

export type SnmpDeviceConfig =
  | SnmpV3DeviceConfig
  | (Endpoint & {
      version: "v2c";
      community: string;
    });

function createUser(config: SnmpV3DeviceConfig): snmp.User {
  if (
    !config.username ||
    !config.authKey ||
    !authProtocols.includes(config.authProtocol) ||
    (config.securityLevel !== "authPriv" && config.securityLevel !== "authNoPriv")
  )
    throw new SnmpPollError("configuration");

  const authentication = {
    name: config.username,
    authProtocol: snmp.AuthProtocols[config.authProtocol],
    authKey: config.authKey,
  };
  if (config.securityLevel === "authNoPriv")
    return { ...authentication, level: snmp.SecurityLevel.authNoPriv };

  if (!config.privacyKey || (config.privacyProtocol && config.privacyProtocol !== "aes"))
    throw new SnmpPollError("configuration");
  return {
    ...authentication,
    level: snmp.SecurityLevel.authPriv,
    privProtocol: snmp.PrivProtocols.aes,
    privKey: config.privacyKey,
  };
}

export function createPollingSession(config: SnmpDeviceConfig, timeout: number, retries: number) {
  const options: Omit<snmp.SessionOptions, "version"> = {
    port: config.port ?? 161,
    transport: isIP(config.host) === 6 ? "udp6" : "udp4",
    timeout,
    retries,
    backoff: 2,
    backwardsGetNexts: false,
    reportOidMismatchErrors: true,
  };
  const version = config.version === undefined ? "v3" : config.version;
  if (version !== "v2c" && version !== "v3") throw new SnmpPollError("configuration");
  if (config.version === "v2c" && !config.community?.trim())
    throw new SnmpPollError("configuration", "unknown", "not_applicable");
  const session =
    config.version === "v2c"
      ? snmp.createSession(config.host, config.community, { ...options, version: snmp.Version2c })
      : snmp.createV3Session(config.host, createUser(config), options);

  let acceptedResponse = false;
  const handleResponse = session.onSimpleGetResponse;
  session.onSimpleGetResponse = function (request, message) {
    // net-snmp has already matched the request ID, version and community here.
    // For V3, also require the configured USM user and security flags.
    if (
      config.version !== "v2c" &&
      (!message.hasAuthentication() ||
        message.msgSecurityParameters?.msgUserName !== config.username ||
        (config.securityLevel === "authPriv" && !message.hasPrivacy()))
    ) {
      request.responseCb(
        new snmp.ResponseInvalidError(
          "Unexpected SNMPv3 security level",
          snmp.ResponseInvalidCode.EAuthFailure,
        ),
      );
      return;
    }
    acceptedResponse = true;
    handleResponse.call(this, request, message);
  };

  return { session, version, hasAcceptedResponse: () => acceptedResponse };
}
