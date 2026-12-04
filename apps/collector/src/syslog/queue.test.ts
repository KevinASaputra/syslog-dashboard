import assert from "node:assert/strict";
import { test } from "node:test";
import { collectorConfig } from "../config.js";
import { IngestionQueue } from "./queue.js";

const defaults = collectorConfig({}).queue;
const packet = (message: string) => ({
  payload: Buffer.from(message),
  receivedAt: new Date(),
  sourceIp: "127.0.0.1",
  sourcePort: 1234,
});
const ignore = () => {};

test("bounds both count and bytes with one batch in flight and drops the newest datagrams", async () => {
  const gate = Promise.withResolvers<void>();
  const writes: string[][] = [];
  const queue = new IngestionQueue(
    { ...defaults, maxMessages: 3, maxBytes: 6, batchSize: 2 },
    5,
    0,
    async (rows) => {
      writes.push(rows.map(({ message }) => message));
      await gate.promise;
    },
    ignore,
  );
  for (const value of ["a", "bb", "mmmm", "ccc", "", "oversized"]) queue.admit(packet(value));
  assert.equal(queue.snapshot().inFlightMessages, 2);
  assert.equal(queue.snapshot().pendingMessages, 1);
  assert.equal(queue.snapshot().bufferedBytes, 6);
  assert.equal(queue.snapshot().droppedQueueFull, 2);
  assert.equal(queue.snapshot().droppedOversized, 1);
  const drained = queue.drain(1000);
  queue.admit(packet("x"));
  gate.resolve();
  await drained;
  assert.deepEqual(writes, [["a", "bb"], ["ccc"]]);
  assert.equal(queue.snapshot().droppedShutdown, 1);
  assert.equal(queue.snapshot().persisted, 3);
  assert.equal(queue.snapshot().bufferedBytes, 0);
});

test("flushes sparse traffic on a timer and reuses generated IDs on retry", async () => {
  const sent = Promise.withResolvers<void>();
  const ids: string[] = [];
  const queue = new IngestionQueue(
    { ...defaults, batchSize: 10, flushIntervalMs: 5, retries: 1 },
    100,
    0,
    async (rows) => {
      ids.push(rows[0].id);
      if (ids.length === 1) throw new Error("temporary");
      sent.resolve();
    },
    ignore,
  );
  queue.admit(packet("one"));
  await sent.promise;
  await queue.drain(1000);
  assert.equal(ids.length, 2);
  assert.equal(ids[0], ids[1]);
  assert.equal(queue.snapshot().retries, 1);
  assert.equal(queue.snapshot().persisted, 1);
});

test("drops pending work after the drain deadline and waits for the bounded in-flight batch", async () => {
  const gate = Promise.withResolvers<void>();
  const queue = new IngestionQueue(
    { ...defaults, batchSize: 1 },
    100,
    0,
    () => gate.promise,
    ignore,
  );
  queue.admit(packet("one"));
  queue.admit(packet("two"));
  const drained = queue.drain(5);
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(queue.snapshot().droppedShutdown, 1);
  assert.equal(queue.snapshot().pendingMessages, 0);
  assert.equal(queue.snapshot().inFlightMessages, 1);
  gate.resolve();
  await drained;
  assert.equal(queue.snapshot().persisted, 1);
});

test("accounts for failed writes and still accepts subsequent messages", async () => {
  const queue = new IngestionQueue(
    { ...defaults, batchSize: 1, retries: 0 },
    100,
    0,
    async (rows) => {
      if (rows[0].message === "failed") throw new Error("write failed");
    },
    ignore,
  );
  queue.admit(packet("failed"));
  queue.admit(packet("good"));
  await queue.drain(1000);
  assert.equal(queue.snapshot().droppedDatabase, 1);
  assert.equal(queue.snapshot().persisted, 1);
});

test("flushes large datagrams in byte-bounded database batches", async () => {
  const writes: string[][] = [];
  const queue = new IngestionQueue(
    { ...defaults, batchSize: 5, batchMaxBytes: 5 },
    5,
    0,
    async (rows) => {
      writes.push(rows.map(({ message }) => message));
    },
    ignore,
  );
  for (const value of ["abc", "de", "fghi", "jk"]) queue.admit(packet(value));
  await queue.drain(1000);
  assert.deepEqual(writes, [["abc", "de"], ["fghi"], ["jk"]]);
});
