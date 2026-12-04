import { setTimeout as delay } from "node:timers/promises";
import { postgresErrorCode } from "@syslog/database/pool";
import type { CollectorConfig } from "../config.js";
import type { CollectorLog } from "../logging.js";
import { type Datagram, prepareBatch, type storeBatch } from "./ingest.js";

type BatchWriter = (rows: Parameters<typeof storeBatch>[1]) => Promise<void>;

export class IngestionQueue {
  private readonly pending: (Datagram | undefined)[];
  private head = 0;
  private size = 0;
  private inFlight = 0;
  private bytes = 0;
  private flushTimer?: ReturnType<typeof setTimeout>;
  private deadlineTimer?: ReturnType<typeof setTimeout>;
  private readonly deadline = new AbortController();
  private readonly drained = Promise.withResolvers<void>();
  private closing = false;
  private readonly counts = {
    received: 0,
    accepted: 0,
    persisted: 0,
    batches: 0,
    retries: 0,
    failedAttempts: 0,
    droppedOversized: 0,
    droppedQueueFull: 0,
    droppedDatabase: 0,
    droppedShutdown: 0,
    highWaterMessages: 0,
    highWaterBytes: 0,
  };

  constructor(
    private readonly config: CollectorConfig["queue"],
    private readonly maxMessageBytes: number,
    private readonly legacyOffsetMinutes: number,
    private readonly write: BatchWriter,
    private readonly log: CollectorLog,
  ) {
    this.pending = new Array(config.maxMessages);
  }

  snapshot() {
    return {
      ...this.counts,
      pendingMessages: this.size,
      inFlightMessages: this.inFlight,
      bufferedBytes: this.bytes,
    };
  }

  admit(datagram: Datagram): void {
    this.counts.received++;
    const bytes = datagram.payload.byteLength;
    if (this.closing) {
      this.counts.droppedShutdown++;
      return;
    }
    if (bytes > this.maxMessageBytes) {
      this.counts.droppedOversized++;
      return;
    }
    if (
      this.size + this.inFlight === this.config.maxMessages ||
      this.bytes + bytes > this.config.maxBytes
    ) {
      this.counts.droppedQueueFull++;
      return;
    }
    this.pending[(this.head + this.size) % this.pending.length] = datagram;
    this.size++;
    this.bytes += bytes;
    this.counts.accepted++;
    this.counts.highWaterMessages = Math.max(
      this.counts.highWaterMessages,
      this.size + this.inFlight,
    );
    this.counts.highWaterBytes = Math.max(this.counts.highWaterBytes, this.bytes);
    this.schedule();
  }

  drain(timeoutMs: number): Promise<void> {
    if (!this.closing) {
      this.closing = true;
      this.deadlineTimer = setTimeout(() => {
        this.deadline.abort();
        this.counts.droppedShutdown += this.size;
        for (const entry of this.take(this.size)) this.bytes -= entry.payload.byteLength;
        this.schedule();
      }, timeoutMs);
      this.schedule();
    }
    return this.drained.promise;
  }

  private take(amount: number): Datagram[] {
    const batch: Datagram[] = [];
    for (let i = 0; i < amount; i++) {
      const entry = this.pending[this.head];
      if (!entry) throw new Error("Invalid ingestion queue state");
      batch.push(entry);
      this.pending[this.head] = undefined;
      this.head = (this.head + 1) % this.pending.length;
    }
    this.size -= amount;
    return batch;
  }

  private schedule(): void {
    if (this.inFlight) return;
    if (!this.size) {
      if (this.closing) {
        clearTimeout(this.deadlineTimer);
        this.drained.resolve();
      }
      return;
    }
    const head = this.pending[this.head];
    if (!head) return;
    const wait = Math.min(
      this.config.flushIntervalMs,
      head.receivedAt.getTime() + this.config.flushIntervalMs - Date.now(),
    );
    if (this.closing || this.size >= this.config.batchSize || wait <= 0) {
      clearTimeout(this.flushTimer);
      this.flushTimer = undefined;
      const batch = this.take(this.batchLength());
      this.inFlight = batch.length;
      void this.flush(batch);
    } else if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => {
        this.flushTimer = undefined;
        this.schedule();
      }, wait);
    }
  }

  private batchLength(): number {
    let bytes = 0;
    const limit = Math.min(this.size, this.config.batchSize);
    for (let i = 0; i < limit; i++) {
      const entry = this.pending[(this.head + i) % this.pending.length];
      if (!entry) throw new Error("Invalid ingestion queue state");
      bytes += entry.payload.byteLength;
      if (i > 0 && bytes > this.config.batchMaxBytes) return i;
    }
    return limit;
  }

  private async flush(batch: Datagram[]): Promise<void> {
    try {
      const rows = prepareBatch(batch, this.legacyOffsetMinutes);
      const signal = this.deadline.signal;
      for (let attempt = 0; ; attempt++) {
        try {
          await this.write(rows);
          break;
        } catch (error) {
          this.counts.failedAttempts++;
          if (attempt >= this.config.retries || signal.aborted) throw error;
          await delay(Math.min(200 * 2 ** attempt, 1000), undefined, { signal });
          this.counts.retries++;
        }
      }
      this.counts.persisted += batch.length;
      this.counts.batches++;
    } catch (error) {
      const expired = this.deadline.signal.aborted;
      if (expired) this.counts.droppedShutdown += batch.length;
      else this.counts.droppedDatabase += batch.length;
      this.log("warn", "batch_unconfirmed", {
        messages: batch.length,
        reason: expired ? "shutdown_deadline" : "database",
        code: postgresErrorCode(error),
      });
    } finally {
      this.inFlight = 0;
      for (const entry of batch) this.bytes -= entry.payload.byteLength;
      this.schedule();
    }
  }
}
