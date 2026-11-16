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

Install dependencies and start PostgreSQL:
```sh
bun install
bun run docker:up
```

Apply database migrations, then run web, collector, and SNMP poller:
```sh
bun run db:migrate
bun run dev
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
## Monitoring limits

The poller reads SNMPv3 system identity, uptime, interface state, and octet counters. Traffic rates are calculated from successive samples. Counter resets or device restarts suppress invalid rates. Syslog ingestion receives UDP messages on port `5514`; configure devices to send to the collector's reachable address. Syslog does not provide network flow details; add NetFlow/IPFIX separately if flow-level visibility is required.

Configure SNMPv3 credentials when registering each device in the dashboard. The dashboard runs at `http://localhost:3000`; syslog listens on UDP `5514`.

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