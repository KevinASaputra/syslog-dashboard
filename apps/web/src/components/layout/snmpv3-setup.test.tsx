import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SnmpSetupSlideshow } from "./snmp-setup-slideshow";
import { Snmpv2Setup } from "./snmpv2-setup";
import { Snmpv3Setup } from "./snmpv3-setup";

test("renders accessible SNMPv3 flow and all setup steps", () => {
  const markup = renderToStaticMarkup(<Snmpv3Setup />);

  expect(markup).toContain("SNMPv3 device polling path");
  expect(markup).toContain("SNMPv3 · read-only");
  expect(markup).toContain("Private poller");
  expect(markup).toContain("Never expose SNMP to the public internet.");
  expect(markup).toContain("Verify polling");
});

test("renders only the default guide in the slideshow", () => {
  const markup = renderToStaticMarkup(
    <SnmpSetupSlideshow v3={<Snmpv3Setup continued />} v2c={<Snmpv2Setup />} />,
  );

  expect(markup).toContain('aria-roledescription="carousel"');
  expect(markup).toContain('aria-pressed="true"');
  expect(markup).toContain('id="snmpv3-setup"');
  expect(markup).not.toContain('id="snmpv2-setup"');
});

test("renders SNMPv2c first when the dashboard opens the embedded guide", () => {
  const markup = renderToStaticMarkup(
    <SnmpSetupSlideshow
      embedded
      initialVersion="SNMPv2c"
      v3={<Snmpv3Setup embedded />}
      v2c={<Snmpv2Setup embedded />}
    />,
  );

  expect(markup).toContain('id="snmpv2-setup"');
  expect(markup).not.toContain('id="snmpv3-setup"');
  expect(markup).toContain('href="/dashboard?snmp=v3"');
  expect(markup).toContain('href="/dashboard?snmp=v2c"');
});

test("renders the SNMPv2c setup with its own SVG definitions and accessibility labels", () => {
  const markup = renderToStaticMarkup(
    <>
      <Snmpv3Setup />
      <Snmpv2Setup />
    </>,
  );
  const sections = [...markup.matchAll(/<section\b.*?<\/section>/g)].map(([section]) => section);
  expect(sections).toHaveLength(2);
  expect(sections[0]).toContain('id="snmpv3-setup"');
  expect(sections[1]).toContain('id="snmpv2-setup"');
  expect(sections[1]).toContain("SNMPv2c · read-only");
  expect(sections[1]).toContain("receives its responses");
  expect(sections[1]).toContain("SNMPv2c does not encrypt community strings or polling traffic.");
  expect(sections[1].match(/<article\b/g)).toHaveLength(4);

  const ids = [...markup.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  expect(ids).toHaveLength(10);
  expect(new Set(ids).size).toBe(ids.length);

  for (const section of sections) {
    const svg = section.match(/<svg\b.*?<\/svg>/)?.[0] ?? "";
    const labels = svg.match(/aria-labelledby="([^"]+)"/)?.[1].split(" ") ?? [];
    const paintIds = [...svg.matchAll(/url\(#([^)]+)\)/g)].map((match) => match[1]);
    expect(labels).toHaveLength(2);
    expect(paintIds).toHaveLength(2);
    for (const id of [...labels, ...paintIds]) expect(svg).toContain(`id="${id}"`);
  }
});
