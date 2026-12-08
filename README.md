# Syslog Platform

Centralized syslog collection and monitoring platform for routers, switches,
servers, and other network devices.

## Technology

- Next.js App Router
- Node.js TypeScript collector
- Bun workspaces
- Biome
- PostgreSQL
- Drizzle ORM and net-snmp
- Docker Compose

## Project structure

```text
apps/web         Next.js dashboard
apps/collector   UDP syslog collector
apps/poller      SNMP poller and monitoring history
packages/snmp    SNMPv2c and SNMPv3 client and MIB decoding
packages/database PostgreSQL schema and migrations
infrastructure   Infrastructure documentation
scripts          Development and testing scripts

```
## Requirements
- Bun 1.3.12 (the version pinned in the workspace and Dockerfiles)
- Node.js 24 or newer
- Docker Desktop
- Git

## Installation
```
bun install --frozen-lockfile
```

Install dependencies from the repository root. All workspaces use the root `bun.lock`
and the hoisted linker in `bunfig.toml`. Root development commands explicitly read
`.env.dev`, and containers receive their settings from Compose at runtime.

Copy `.env.example` to `.env.dev`. Fill in `POSTGRES_PASSWORD` and `SNMP_CREDENTIAL_KEY`
before starting services. Use the existing database role password and encryption key when
connecting to an existing installation. On a new installation, use a unique database password
and generate a 32-byte key. Run this command from the repository root in PowerShell or a POSIX shell:

```sh
node -e "require('node:fs').writeFileSync('.env.snmp-key', 'SNMP_CREDENTIAL_KEY=' + require('node:crypto').randomBytes(32).toString('base64') + '\n', { flag: 'wx', mode: 0o600 })"
```

The command creates an ignored file without printing the key or replacing an existing file.
On Windows, use a private directory with restricted ACLs. Transfer the value into `.env.dev`
for development or your secret manager for production. Keep only the copies you need.
Supply the same key to web and poller at runtime. Both accept canonical Base64 or Base64URL
representations of exactly 32 bytes, with or without the trailing `=`.

Start PostgreSQL and the migration service with the development override. The published
PostgreSQL port is bound to `127.0.0.1`, so you can create the initial admin from the host.

```sh
docker compose --env-file .env.dev -f compose.yaml -f compose.dev.yaml run --rm --build migrate
bun run admin:create
```

Run `bun run dev` for host development or `bun run docker:dev:up` for Compose Watch.
The Compose command builds `syslog-platform-dev` once for migrations, web, collector, and poller.
The root collector command reads the database and Syslog settings from `.env.dev`.
The web and poller commands use the same `.env.dev` for the SNMP key and runtime settings.
For a local production-image check, `bun run docker:up:build` starts the base stack with
an internal PostgreSQL service.

In development, sign in at `http://localhost:3000/login`.
Admins can create and deactivate accounts under **Users**.

For host commands, `DATABASE_URL` takes precedence over the `POSTGRES_*` fields. If it is
empty, the shared connection configuration uses those fields, with host and port defaults
of `127.0.0.1` and `5432`. The base and development Compose stacks give all four jobs
the same connection settings for the internal `postgres:5432`. Shell values can override
the selected environment file. Host commands read values literally. Use single quotes
around values containing `$` when sharing an env file with Compose, and percent-encode
credentials in URLs.

## Dashboard and device connectivity

The public landing page explains the platform. Sign in at `http://localhost:3000/login` to open the authenticated monitoring dashboard.

For local SNMP polling, allow the poller host to reach each device on UDP `161`, and allow that source address in the device's SNMP agent ACL. Use read-only credentials. For SNMPv3, prefer `authPriv`. Device credentials are encrypted before storage.

Syslog travels separately from each device to the collector on UDP `5514` by default.
In Compose, set `SYSLOG_BIND_ADDRESS` to the collector host's LAN or tunnel IPv4 address
when possible. The default `0.0.0.0` preserves ingestion on all IPv4 interfaces. Set
`SYSLOG_UDP_PORT` to change the published port and configure devices accordingly. Restrict
incoming traffic to authorized sources at the host firewall. When running the collector
directly on the host, use `SYSLOG_HOST` and `SYSLOG_UDP_PORT` to configure its listener.
See the [Syslog collector guide](apps/collector/README.md) for queue limits, batch settings,
drop metrics, and the local load test.

For a future VPS deployment, use a private WireGuard tunnel between the VPS and device network. Restrict SNMP UDP `161` and syslog UDP `5514` to private/tunnel addresses. Never expose SNMP to the public internet. WireGuard deployment is not currently implemented.
## SNMP monitoring

See the [Windows 11 SNMP Docker lab](infrastructure/snmp-agent/README.md) for a local
Net-SNMP agent, SNMPv2c and SNMPv3 dashboard registration, and repeatable integration tests.

New devices default to SNMPv2c. When polling is enabled, configure a read-only community on
the device, enter it in the dashboard, and confirm its read-only access. SNMPv2c sends the
community string unencrypted. Isolate polling in a management VLAN, restrict the agent ACL to
the poller's source IP, and allow UDP `161` (or the configured agent port) only between the
poller and approved devices.
Select SNMPv3 for an agent configured for `authPriv` or `authNoPriv`. Each device keeps its selected
protocol throughout polling and retries. The **Devices** detail page shows SNMP
reachability, CPU, RAM, disk usage, uptime, interface state, traffic totals, bandwidth, and recent
system samples. PostgreSQL stores the samples and reachability changes.

Keep `SNMP_CREDENTIAL_KEY` as a runtime secret shared by web and poller. The dashboard encrypts
the community before saving it, and the poller decrypts it for each poll. Enter the community
through the HTTPS dashboard. Keep it out of source files, logs, and Docker build arguments.

Compose applies database migrations before the poller and dashboard start. For host development
against a separate PostgreSQL instance, run `bun run db:migrate` first. Migration
`0007_snmp_protocol_version` keeps existing devices on SNMPv3 with their current credentials.
`0008_device_credential_presence` lets the edit form check which credentials are already stored
without granting web access to the encrypted values.
When using the separate runtime roles, apply `packages/database/operations/runtime-grants.sql`
again after migrating, then roll out the dashboard and all poller workers before registering
SNMPv2c devices.

The SNMP view should allow the system group, IF-MIB/IF-MIB extensions, and HOST-RESOURCES-MIB
for Linux, Windows Server, and other compatible agents. Match the registered protocol to the
device's configured agent. For Cisco devices identified by `sysObjectID`, the poller also tries CISCO-PROCESS-MIB
and CISCO-MEMORY-POOL-MIB when the standard CPU or RAM metrics are unavailable. Storage
coverage depends on the volumes exposed in `hrStorageTable`. An SNMP response can still
produce a partial sample if a later request times out.

Bandwidth is shown in bits per second from two consecutive observations of each counter.
Inbound and outbound counters each use their SNMP response timestamp. Rates are unavailable
after a restart, counter discontinuity, missed sample, or counter width change. A wrap requires
continuity metadata and a delta consistent with the reported link speed. Legacy 32-bit rates
also require samples close enough to rule out multiple wraps.

Remove `POLL_INTERVAL_MS` from existing environment files. Use `POLL_SCAN_INTERVAL_MS` to
control how often the poller scans for due devices. The registered per-device interval determines
when each device is due. The same settings and defaults apply to host development, Docker
development, and production.

| Poller setting | Default | Accepted integers | Purpose |
| --- | --- | --- | --- |
| `POLL_SCAN_INTERVAL_MS` | 5000 | 1–60000 | Delay between due-device scans. |
| `POLL_BATCH_SIZE` | 25 | 1–1000 | Maximum devices claimed per scan per worker. |
| `POLL_CONCURRENCY` | 5 | 1–100 | Number of devices polled simultaneously. |
| `POLL_RETRY_BASE_MS` | 5000 | 1–300000 | Delay before retrying a failed poll. |
| `POLL_RETRY_MAX_MS` | 300000 | Base delay–3600000 | Cap on exponentially increasing poll retry delays. |
| `SNMP_TIMEOUT_MS` | 3000 | 1–60000 | Timeout for an individual SNMP request in milliseconds. |
| `SNMP_RETRIES` | 1 | 0–5 | Retries for a timed-out request with a doubled wait after each timeout. |
| `SNMP_REQUEST_CONCURRENCY` | 3 | 1–10 | Concurrent requests per device after engine discovery. |
| `SNMP_POLL_TIMEOUT_MS` | 45000 | 1–300000 | Deadline for the complete device poll in milliseconds. |

Apply migration `0004_snmp_poller_reliability` before starting Phase 3 workers, and stop any older
pollers before the rollout. Multiple Phase 3 workers can share PostgreSQL and the same
`SNMP_CREDENTIAL_KEY`. Compose can start additional replicas with `--scale poller=2`.
Workers claim due devices by `next_poll_at` and verify lease ownership when writing. A crashed
worker's leases expire after the configured polling deadline plus 30 seconds. A graceful shutdown
cancels active SNMP sessions and releases their leases. Workers log JSON with device IDs and
classified outcomes.

PostgreSQL records transport in `devices.snmp_transport_status`, authentication in
`devices.snmp_authentication_status`, and metric availability in `devices.snmp_metric_status`.
An explicit SNMPv3 security rejection is recorded as `failed`. If an agent silently drops the
authentication exchange, its authentication status stays `unknown`. An authenticated device that
omits optional MIBs may report `partial` on its regular cadence. SNMPv2c records authentication
as `not_applicable`. Request failures trigger the
configured retry delay and retain any samples already collected.

A verified complete `ifIndex` walk marks missing interfaces with `interfaces.stale_at` and
retains their sample history. An interface is stale when `stale_at` is set or `fresh_until` has
passed. Metric freshness expires two device polling intervals after the last confirmed observation.
For an active interface, use `in_counter_fresh_until` and `out_counter_fresh_until`. Use
`devices.snmp_metric_fresh_until` for the `system`, `cpu`, `memory`, `disks`, and `traffic`
groups. A missing expiration means the metric has yet to be confirmed by Phase 3.

Set `POLL_TEST_DATABASE_URL` to a local PostgreSQL test database to run the poller integration
tests with `bun test apps/poller packages/snmp packages/core`. The database role needs permission
to create isolated schemas.

## Production deployment

See the [PostgreSQL operations guide](packages/database/operations/README.md) for roles,
retention, migration rollout, backup and restore, and the Phase 6 measurements.

Use the base Compose configuration with a restricted runtime environment file or shell
variables supplied by your secret manager. Keep runtime environment files out of Git, Docker
build contexts, and reports. Use `docker compose --env-file .env.production config --quiet`
to validate without printing resolved values.

```sh
docker compose --env-file .env.production up -d --build
docker compose --env-file .env.production ps -a migrate
docker compose --env-file .env.production logs migrate
```

The one-shot `migrate` service waits for PostgreSQL. Web, collector, and poller start only
after it exits successfully. The migration image uses the checked-in SQL and Drizzle journal.
Running it again applies only pending migrations. Provision the first admin from a trusted
environment that can reach the same database.

For an existing installation, back up the database and test the upgrade on a restore first.
Stop the three application services before rolling out schema changes. Reuse the
`syslog-postgres-data` volume and existing database credentials, then run the production
commands above. Migration 0003 consolidates duplicate interface rows and reattaches their
poll samples. Databases previously created outside the Drizzle migration workflow need their
schema and migration history reconciled on a restored copy before rollout. If migration fails,
inspect `logs migrate`, correct the configuration or schema issue, then rerun `up`.

The web port binds to `127.0.0.1` by default. Put a TLS reverse proxy in front of it with a
trusted certificate, redirect HTTP to HTTPS, and forward the original `Host` and HTTPS scheme
(`X-Forwarded-Proto`). Keep the hostname consistent with `Origin` so Next.js Server Actions
can enforce their origin check. Production session cookies require HTTPS. Use the development
stack for ordinary local HTTP sign-in. Keep request bodies out of proxy and application logs.

## SNMP encryption key rotation

Use `bun run db:rotate-snmp-credentials` from an authorized administration host. It defaults
to a dry run. The explicit `--apply` mode verifies existing ciphertext and re-encrypts all
SNMP credential columns in a single transaction. Follow the backup, maintenance, cutover,
and rollback procedure before applying it. [Credential rotation runbook](docs/SECURITY_REPORT.md#menjalankan-rotasi-kunci-snmp)

## Development commands

#### Docker development with hot reload

Compose Watch syncs source changes. Collector and poller restart, while Next.js refreshes web
changes. The Next.js development cache lives in the web container. Rebuild or recreate the
containers after changing dependencies or environment settings. Rebuild the migration image
after adding migration files.
```sh
bun run docker:dev:up
```

Stop the development stack without deleting PostgreSQL data:
```sh
bun run docker:dev:down
```

#### View container status:

```js
bun run docker:status
```

#### View logs:
```js
bun run docker:logs
```

#### Stop containers:
```js
bun run docker:down
```

#### Code quality
```js
bun run check
bun run test
bun run typecheck
bun run build
bun run build:bundles
bun run ci
```

#### Test syslog ingestion
```js
.\scripts\send-test-syslog.ps1
```
