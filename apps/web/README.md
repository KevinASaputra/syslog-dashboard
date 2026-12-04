# Syslog Dashboard

The Next.js App Router dashboard uses PostgreSQL for authentication, device inventory, and
monitoring data. Start it from the repository root after applying migrations and creating
the first administrator.

```sh
bun run dev:web
```

Open `http://localhost:3000/login`. The development command loads `.env.dev` from the root.
Set `DATABASE_URL` or provide `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`,
`POSTGRES_HOST`, and `POSTGRES_PORT`. Compose uses the internal PostgreSQL address and
starts the dashboard after the `migrate` service succeeds.

Set `SNMP_CREDENTIAL_KEY` to the same 32-byte Base64 or Base64URL value as the poller. Next.js
validates it at server startup. The device registration Server Action encrypts the SNMPv3
authentication and privacy secrets before writing to PostgreSQL. Supply the encryption key
through the runtime environment. Keep it out of any `NEXT_PUBLIC_*` variables and build arguments.

The production image runs the Next.js standalone server as the unprivileged `node` user.
Production uses Secure session cookies. Serve the dashboard over HTTPS and preserve the
public `Host` header and scheme at the reverse proxy so Server Action origin checks work.
See the [root README](../../README.md) for Compose setup and the encryption key rotation procedure.
