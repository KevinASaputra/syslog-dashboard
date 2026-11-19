# Syslog Platform

Centralized syslog collection and monitoring platform for routers, switches,
servers, and other network devices.

## Technology

- Next.js App Router
- Node.js TypeScript collector
- Bun workspaces
- Biome
- PostgreSQL
- Redis
- Docker Compose

## Project structure

```text
apps/web         Next.js dashboard
apps/collector   UDP syslog collector
apps/poller      SNMPv3 poller and monitoring history
packages/snmp    SNMPv3 client and MIB decoding
packages/database PostgreSQL schema and migrations
infrastructure   Infrastructure documentation
scripts          Development and testing scripts

```
## Requirements
- Bun 1.3 or newer
- Node.js 24 or newer
- Docker Desktop
- Git

## Installation
```
bun install
```

Copy `.env.example` to `.env.dev`, then replace `POSTGRES_PASSWORD` and `SNMP_CREDENTIAL_KEY`.

Generate the encryption key with:
```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Start PostgreSQL and apply the migrations:

```sh
docker compose --env-file .env.dev up -d postgres
bun run db:migrate
```

Build and start the dashboard, collector, and SNMP poller:

```sh
bun run docker:up:build
```

## First administrator

Create the first admin after migrations. The prompt does not echo your password:

```sh
bun run admin:create
```

Then sign in at `http://localhost:3000/login`. Admins can create and deactivate accounts under **Users**. Store `SNMP_CREDENTIAL_KEY` securely; rotating it without re-encrypting stored credentials makes them unreadable. Use SNMPv3 read-only credentials.

## Dashboard and device connectivity

The public landing page explains the platform. Sign in at `http://localhost:3000/login` to open the authenticated monitoring dashboard.

For local SNMPv3 polling, allow the poller host to reach each device on UDP `161`, and allow that source address in the device's SNMP agent ACL. Use read-only credentials and prefer `authPriv`. Device credentials are encrypted before storage.

Syslog travels separately from each device to the collector on UDP `5514`. Configure the device with the collector's reachable address and permit that source/destination path through firewalls.

For a future VPS deployment, use a private WireGuard tunnel between the VPS and device network. Restrict SNMP UDP `161` and syslog UDP `5514` to private/tunnel addresses. Never expose SNMP to the public internet. WireGuard deployment is not currently implemented.
## SNMPv3 monitoring

Run `bun run db:migrate` before starting the updated poller and dashboard. Register the device with
read-only SNMPv3 credentials and its polling interval. The **Devices** detail page shows SNMP
reachability, CPU, RAM, disk usage, uptime, interface state, traffic totals, bandwidth, and recent
system samples. PostgreSQL stores the samples and reachability changes.

The SNMP view should allow the system group, IF-MIB/IF-MIB extensions, and HOST-RESOURCES-MIB
for Linux, Windows Server, and other compatible agents. The Windows SNMP agent must support
SNMPv3. For Cisco devices identified by `sysObjectID`, the poller also tries CISCO-PROCESS-MIB
and CISCO-MEMORY-POOL-MIB when the standard CPU or RAM metrics are unavailable. Storage
coverage depends on the volumes exposed in `hrStorageTable`. An SNMP response can still
produce a partial sample if a later request times out.

Bandwidth is shown in bits per second from two consecutive samples. Rates are unavailable
after a restart, counter discontinuity, missed sample, or counter width change. Legacy
32-bit rates require a reported interface speed and samples close enough to rule out
unobserved wraps. Historical octet totals are retained, and rates start once two comparable samples
are available.

`POLL_SCAN_INTERVAL_MS` replaces the former global `POLL_INTERVAL_MS` setting.

| Poller setting | Default | Purpose |
| --- | --- | --- |
| `POLL_SCAN_INTERVAL_MS` | 5000 | Delay between due-device scans. Each device uses its registered interval. |
| `POLL_CONCURRENCY` | 5 | Number of devices polled simultaneously. |
| `SNMP_TIMEOUT_MS` | 3000 | Timeout for an individual SNMP request. |
| `SNMP_RETRIES` | 1 | Retries for a timed-out request. |
| `SNMP_REQUEST_CONCURRENCY` | 3 | Concurrent requests per device after engine discovery. |
| `SNMP_POLL_TIMEOUT_MS` | 45000 | Deadline for the entire device poll. |

## Services  :

#### Service Address


```js
Web             http://localhost:3000
Syslog UDP	udp://localhost:5514
PostgreSQL	localhost:5432
Redis	        localhost:6379
```

#### Full Docker environment
Set `SNMP_CREDENTIAL_KEY` in `.env.dev` to a valid secret before starting Docker services.
```js
bun run docker:up:build
```

#### Docker development with hot reload
Set `SNMP_CREDENTIAL_KEY` in `.env.dev` before starting. Compose Watch syncs source changes; collector and poller restart, while Next.js refreshes web changes. Dependency or environment changes require rebuilding or recreating containers.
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
bun run check:fix
bun run typecheck
bun run build
```

#### Test syslog ingestion
```js
.\scripts\send-test-syslog.ps1
```
