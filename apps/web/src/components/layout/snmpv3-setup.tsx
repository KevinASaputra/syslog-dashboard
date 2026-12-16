import { allowPollerStep, type SnmpSetupConfig, SnmpSetupSection } from "./snmp-setup-section";

const config: SnmpSetupConfig = {
  id: "snmpv3-setup",
  version: "SNMPv3",
  heading: { before: "Bring", highlight: "your network", after: "into view." },
  description:
    "Connect physical switches, routers, and servers with SNMPv3. Setup labels vary by vendor; use these steps as your checklist.",
  pollingPath: {
    title: "SNMPv3 polling path",
    description: "Encrypted read-only requests stay on your private network.",
    deviceSubtitle: "SNMPv3 · read-only",
    requestLegend: "Encrypted SNMPv3 request",
    svgDescription:
      "Read-only SNMPv3 requests travel from a network device through a private poller to the monitoring dashboard.",
  },
  steps: [
    {
      title: "Enable SNMPv3",
      text: "Create a read-only user on your device. Prefer authPriv with SHA authentication and AES privacy where supported.",
    },
    allowPollerStep,
    {
      title: "Register the device",
      text: "In the dashboard, add its reachable address and enter matching SNMPv3 username, security level, and credentials.",
    },
    {
      title: "Verify polling",
      text: "Check device status, uptime, and interfaces in the dashboard. If offline, verify credentials, route, and UDP 161 access.",
    },
  ],
  securityNote:
    "SNMPv3 credentials are encrypted at rest. Keep device management traffic on a private network or restricted tunnel.",
};

export function Snmpv3Setup({ continued, embedded }: { continued?: boolean; embedded?: boolean }) {
  return <SnmpSetupSection config={config} continued={continued} embedded={embedded} />;
}
