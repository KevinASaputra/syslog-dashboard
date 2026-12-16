import { redirect } from "next/navigation";

export default function DashboardSnmpSetupPage() {
  redirect("/dashboard?snmp=v2c");
}
