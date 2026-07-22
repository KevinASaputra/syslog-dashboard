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

Copy development environment files:
```
Copy-Item .env.example .env.dev
Copy-Item apps\collector\.env.example apps\collector\.env.dev
Local development
```

Start PostgreSQL and Redis:
```
bun run docker:up
Run web and collector locally:
bun run dev
```
## Services  :

#### Service Address


```js
Web             http://localhost:3000
Syslog UDP	udp://localhost:5514
PostgreSQL	localhost:5432
Redis	        localhost:6379
```

#### Full Docker environment
```js
bun run docker:up:build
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