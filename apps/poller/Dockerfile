# syntax=docker/dockerfile:1

FROM node:24-alpine AS dependencies
COPY --from=oven/bun:1.3.12-alpine /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
COPY apps/collector/package.json ./apps/collector/
COPY apps/poller/package.json ./apps/poller/
COPY apps/web/package.json ./apps/web/
COPY packages/core/package.json ./packages/core/
COPY packages/database/package.json ./packages/database/
COPY packages/snmp/package.json ./packages/snmp/

RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile

FROM dependencies AS builder
COPY apps/poller/src ./apps/poller/src
COPY packages/core/src ./packages/core/src
COPY packages/database/src ./packages/database/src
COPY packages/snmp/src ./packages/snmp/src
RUN bun run --filter @syslog/poller build:container

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/apps/poller/dist/poller.cjs ./poller.cjs

USER node
CMD ["node", "poller.cjs"]
