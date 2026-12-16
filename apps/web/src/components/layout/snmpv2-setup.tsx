import { allowPollerStep, type SnmpSetupConfig, SnmpSetupSection } from "./snmp-setup-section";

const config: SnmpSetupConfig = {
  id: "snmpv2-setup",
  version: "SNMPv2c",
  heading: { before: "Connect", highlight: "your network", after: "with SNMPv2c." },
  description:
    "Connect physical switches, routers, and servers with SNMPv2c using read-only community strings. Setup labels vary by vendor; use these steps as your checklist.",
  pollingPath: {
    title: "SNMPv2c polling path",
    description: "Read-only SNMPv2c requests stay on your restricted private network.",
    deviceSubtitle: "SNMPv2c · read-only",
    requestLegend: "SNMPv2c polling request",
    svgDescription:
      "The private poller sends read-only SNMPv2c requests to the network device, receives its responses, and provides the collected metrics to the dashboard.",
  },
  steps: [
    {
      title: "Enable SNMPv2c",
      text: "Configure a read-only community string on your device. Avoid default community strings and disable read-write access.",
    },
    allowPollerStep,
    {
      title: "Register the device",
      text: "In the dashboard, add its reachable address, select SNMPv2c, and enter the matching read-only community string.",
    },
    {
      title: "Verify polling",
      text: "Check device status, uptime, and interfaces in the dashboard. If offline, verify the community string, network route, ACL, and UDP 161 access.",
    },
  ],
  securityNote:
    "SNMPv2c does not encrypt community strings or polling traffic. Keep device management traffic on a restricted private network or secure tunnel, enforce read-only access, and allow only authorized poller IP addresses.",
};

export function Snmpv2Setup({ embedded }: { embedded?: boolean }) {
  return <SnmpSetupSection config={config} continued embedded={embedded} />;
}
