# Syslog Collector

Node.js TypeScript service that receives syslog messages from network devices.

## Current support

- UDP IPv4
- Configurable UDP port
- Configurable maximum message size
- Graceful shutdown
- Structured console output

## Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `SYSLOG_HOST` | `0.0.0.0` | Listening address |
| `SYSLOG_UDP_PORT` | `5514` | UDP listening port |
| `SYSLOG_MAX_MESSAGE_BYTES` | `65535` | Maximum message size |
| `DATABASE_URL` | None | PostgreSQL connection |
| `REDIS_URL` | None | Redis connection |

## Development

```bash
bun --cwd apps/collector run dev
```
Although Bun runs the workspace command, the collector runtime is Node.js.

## Build
```bash
bun --cwd apps/collector run build
```

## Output :
```bash
dist/index.js
```
## Production
```
bun --cwd apps/collector run start
```

## Docker
##### Build from the repository root:
```bash
docker compose --env-file .env.dev build collector
```
##### Run :
```bash
docker compose --env-file .env.dev up -d collector
```
##### View logs :
````bash
docker compose --env-file .env.dev logs -f collector
````

##### Test UDP message :
```.\scripts\send-test-syslog.ps1```

##### Roadmap : 
```js
RFC 3164 parser
RFC 5424 parser
Redis Streams queue
PostgreSQL persistence
TCP syslog
TLS syslog
Rate limiting
Device authentication
```