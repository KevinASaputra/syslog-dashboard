import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Snmpv3Setup } from "./snmpv3-setup";

test("renders accessible SNMPv3 flow and all setup steps", () => {
  const markup = renderToStaticMarkup(<Snmpv3Setup />);

  expect(markup).toContain("SNMPv3 device polling path");
  expect(markup).toContain("SNMPv3 · read-only");
  expect(markup).toContain("Private poller");
  expect(markup).toContain("Never expose SNMP to the public internet.");
  expect(markup).toContain("Verify polling");
});
