# Syslog Collector

The collector receives IPv4 UDP syslog and writes batches to PostgreSQL. Start it from the
repository root with `bun run dev:collector`. This loads Syslog and database settings from
`.env.dev` and gives exported environment variables precedence. Compose supplies the same
settings to the container. Standalone Node builds read `apps/collector/.env` from that workspace
through `bun --cwd apps/collector run start`.

```sh
bun --cwd apps/collector run build
bun --cwd apps/collector run start
```

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `SYSLOG_HOST` | `0.0.0.0` | IPv4 address used when running on the host. |
| `SYSLOG_UDP_PORT` | 5514 | UDP listener port locally and published UDP port in Compose. |
| `SYSLOG_BIND_ADDRESS` | `0.0.0.0` | IPv4 address of the published Compose port. |
| `SYSLOG_MAX_MESSAGE_BYTES` | 65535 | Maximum accepted datagram size. |
| `SYSLOG_UDP_RECV_BUFFER_BYTES` | 1048576 | Requested socket receive buffer in bytes. The OS may cap it. |
| `SYSLOG_QUEUE_MAX_MESSAGES` | 8192 | Total datagrams buffered, including the current batch. |
| `SYSLOG_QUEUE_MAX_BYTES` | 16777216 | Total raw bytes buffered, including the current batch. |
| `SYSLOG_BATCH_SIZE` | 256 | Maximum rows written per PostgreSQL batch. |
| `SYSLOG_BATCH_MAX_BYTES` | 1048576 | Maximum raw datagram bytes in one batch. |
| `SYSLOG_BATCH_FLUSH_MS` | 25 | Wait before flushing a batch that has room for more rows. |
| `SYSLOG_DB_TIMEOUT_MS` | 3000 | PostgreSQL statement timeout in milliseconds. |
| `SYSLOG_DB_RETRIES` | 2 | Extra attempts per failed batch, with bounded backoff. |
| `SYSLOG_METRICS_INTERVAL_MS` | 10000 | Interval between JSON ingestion summaries. |
| `SYSLOG_SHUTDOWN_TIMEOUT_MS` | 20000 | Drain budget before discarding pending datagrams. The active database call may finish within its own timeout. |
| `SYSLOG_RFC3164_OFFSET_MINUTES` | 0 | Fixed UTC offset for RFC 3164 senders. Use `420` for WIB senders. |
| `DATABASE_URL` | unset | Connection URL for host runs. Takes precedence over `POSTGRES_*`. |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT` | environment | Shared PostgreSQL settings used by Compose and host runs. |

Message count and byte limits apply independently. When either is reached, the collector drops
the newest datagram and increments `droppedQueueFull`. UDP senders receive no backpressure
signal. The `ingestion_metrics` and `shutdown_completed` events report cumulative received,
accepted, and persisted counts, queue high-water marks, retries, and drops by reason. The
`received` counter starts at UDP socket delivery, so OS or network drops can occur before it.
An exhausted batch is counted as an unconfirmed persistence failure. If a connection fails after
commit, a retry uses the same row IDs to prevent re-insertion.

PostgreSQL receives one statement per batch. The statement looks up device IDs, inserts log rows,
and advances each affected device's `last_log_at` once to its latest receipt time. Log timestamps
use socket receipt time even when a batch is delayed. Shutdown closes the UDP listener, drains
the queue, and closes the pool.

RFC 5424 message IDs and structured data are stored in the existing `message_id` and
`structured_data` columns. Structured data is a JSON array of elements with ordered name and
value pairs. Invalid event timestamps are stored as SQL NULL. RFC 3164 uses the configured UTC
offset and infers the nearest year from the receipt time. Event timestamps have millisecond
precision. The decoded raw message retains the original timestamp and payload, with NUL removed
for PostgreSQL compatibility. A process ID longer than the storage column is truncated in the
metadata and retained in the raw message.

## Local load test in PowerShell

Use a disposable PostgreSQL database listening on loopback and a role that can create schemas.
The test creates and removes its own schema. It sends UDP datagrams to an ephemeral loopback port
and records sender counts, observed receives, queue drops, database writes, and elapsed time.

```powershell
$env:COLLECTOR_TEST_DATABASE_URL = Read-Host 'Local PostgreSQL URL for the load test'
bun --no-env-file scripts/collector-load.ts
```

The scenarios compare 12,000 messages with batch sizes 1 and 256. A separate burst sends
4,000 messages while holding a device-row lock and confirms that the configured 128-message
buffer stays bounded. The test checks actual PostgreSQL rows, structured data, retry idempotence,
invalid timestamp handling, and monotonic device receipt times.
