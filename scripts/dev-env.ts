import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const settings = parseEnv(readFileSync(new URL("../.env.dev", import.meta.url), "utf8"));
const [command, ...args] = process.argv.slice(2);
if (!command) throw new Error("A development command is required");

if (command === "collector") {
  for (const [name, value] of Object.entries(settings)) {
    if (name === "DATABASE_URL" || name.startsWith("POSTGRES_") || name.startsWith("SYSLOG_"))
      process.env[name] ??= value;
  }

  delete process.env.SNMP_CREDENTIAL_KEY;
  await import("../apps/collector/src/index.js");
} else {
  const child = spawn(process.execPath, ["--no-env-file", command, ...args], {
    env: { ...settings, ...process.env },
    stdio: "inherit",
  });
  const signals = ["SIGINT", "SIGTERM"] as const;
  const forward = (signal: NodeJS.Signals) => child.kill(signal);
  for (const signal of signals) process.on(signal, forward);
  try {
    const [code] = await once(child, "close");
    process.exitCode = code ?? 1;
  } finally {
    for (const signal of signals) process.off(signal, forward);
  }
}
