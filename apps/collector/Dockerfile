# syntax=docker/dockerfile:1

FROM oven/bun:1.3.12-alpine AS dependencies

WORKDIR /app

COPY package.json bun.lock ./

COPY apps/web/package.json ./apps/web/package.json
COPY apps/collector/package.json ./apps/collector/package.json
COPY apps/poller/package.json ./apps/poller/package.json
COPY packages/core/package.json ./packages/core/package.json
COPY packages/snmp/package.json ./packages/snmp/package.json
COPY packages/database/package.json ./packages/database/package.json


RUN bun install --frozen-lockfile

FROM node:24-alpine AS builder

WORKDIR /app

COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=dependencies /app/apps/collector/node_modules ./apps/collector/node_modules

COPY apps/collector ./apps/collector


WORKDIR /app/apps/collector

RUN ../../node_modules/.bin/tsc --project tsconfig.build.json

FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV SYSLOG_HOST=0.0.0.0
ENV SYSLOG_UDP_PORT=5514
ENV SYSLOG_MAX_MESSAGE_BYTES=65535

RUN addgroup --system --gid 1001 collector \
    && adduser --system --uid 1001 collector

COPY --from=builder --chown=collector:collector /app/node_modules ./node_modules
COPY --from=builder --chown=collector:collector /app/apps/collector/node_modules ./apps/collector/node_modules
COPY --from=builder --chown=collector:collector /app/apps/collector/dist ./apps/collector/dist

USER collector

EXPOSE 5514/udp

CMD ["node", "apps/collector/dist/index.js"]