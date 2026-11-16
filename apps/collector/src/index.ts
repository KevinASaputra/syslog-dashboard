import dgram from "node:dgram";
import process from "node:process";
import { closeIngestion, ingestSyslog } from "./syslog/ingest.js";
import { parseSyslog } from "./syslog/parser.js";

const DEFAULT_HOST = "0.0.0.0";
const DEFAULT_PORT = 5514;
const DEFAULT_MAX_MESSAGE_BYTES = 65_535;

function readIntegerEnvironment(name: string, defaultValue: number): number {
  const rawValue = process.env[name];

  if (rawValue === undefined || rawValue === "") {
    return defaultValue;
  }

  const parsedValue = Number.parseInt(rawValue, 10);

  if (!Number.isInteger(parsedValue)) {
    throw new Error(`Environment variable ${name} must be a valid integer`);
  }

  return parsedValue;
}

const host = process.env.SYSLOG_HOST ?? DEFAULT_HOST;
const port = readIntegerEnvironment("SYSLOG_UDP_PORT", DEFAULT_PORT);
const maxMessageBytes = readIntegerEnvironment(
  "SYSLOG_MAX_MESSAGE_BYTES",
  DEFAULT_MAX_MESSAGE_BYTES,
);

const server = dgram.createSocket("udp4");

server.on("error", (error) => {
  console.error("[collector] UDP server error", {
    message: error.message,
    stack: error.stack,
  });
});

server.on("listening", () => {
  const address = server.address();

  console.info(`[collector] Listening on udp://${address.address}:${address.port}`);
});

server.on("message", (buffer, remoteInfo) => {
  if (buffer.byteLength > maxMessageBytes) {
    console.warn("[collector] Message rejected", {
      reason: "message_too_large",
      size: buffer.byteLength,
      maxMessageBytes,
      sourceIp: remoteInfo.address,
      sourcePort: remoteInfo.port,
    });

    return;
  }

  const rawMessage = buffer.toString("utf8").replaceAll("\0", "").trim();
  const receivedAt = new Date();

  void ingestSyslog(parseSyslog(rawMessage, receivedAt), remoteInfo.address, remoteInfo.port).catch(
    (error: unknown) => {
      console.error(
        "[collector] Syslog persistence failed",
        error instanceof Error ? error.message : "unknown error",
      );
    },
  );
});

function shutdown(signal: NodeJS.Signals): void {
  console.info(`[collector] Received ${signal}`);

  server.close(() => {
    console.info("[collector] UDP server closed");
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

server.bind(port, host);

