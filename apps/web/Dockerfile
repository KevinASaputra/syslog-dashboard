# syntax=docker/dockerfile:1

FROM oven/bun:1.3.12-alpine AS base

WORKDIR /app

# ---------------------------------------------------------
# Dependency installation
# ---------------------------------------------------------
FROM base AS dependencies

COPY package.json bun.lock ./
COPY apps/web/package.json ./apps/web/package.json
COPY packages/core/package.json ./packages/core/package.json
COPY apps/collector/package.json ./apps/collector/package.json
COPY apps/poller/package.json ./apps/poller/package.json
COPY packages/snmp/package.json ./packages/snmp/package.json
COPY packages/database/package.json ./packages/database/package.json

RUN bun install --frozen-lockfile

# ---------------------------------------------------------
# Build Next.js
# ---------------------------------------------------------
FROM base AS builder

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=dependencies /app/apps/web/node_modules ./apps/web/node_modules

COPY package.json bun.lock ./
COPY apps/web ./apps/web
COPY packages/core ./packages/core

WORKDIR /app/apps/web

RUN bun run build

# ---------------------------------------------------------
# Production runtime
# ---------------------------------------------------------
FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

RUN addgroup --system --gid 1001 nodejs \
    && adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs \
  /app/apps/web/.next/standalone ./

COPY --from=builder --chown=nextjs:nodejs \
  /app/apps/web/.next/static ./apps/web/.next/static

COPY --from=builder --chown=nextjs:nodejs \
  /app/apps/web/public ./apps/web/public

USER nextjs

EXPOSE 3000

CMD ["node", "apps/web/server.js"]