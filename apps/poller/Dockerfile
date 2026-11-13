FROM oven/bun:1.3.12-alpine AS dependencies
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/poller/package.json ./apps/poller/package.json
COPY packages/core/package.json ./packages/core/package.json
COPY packages/snmp/package.json ./packages/snmp/package.json
COPY packages/database/package.json ./packages/database/package.json
RUN bun install --frozen-lockfile

FROM node:24-alpine AS builder
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=dependencies /app/apps/poller/node_modules ./apps/poller/node_modules
COPY --from=dependencies /app/packages ./packages
COPY apps/poller ./apps/poller
WORKDIR /app/apps/poller
RUN ../../node_modules/.bin/tsc --project tsconfig.build.json

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/poller/dist ./dist
CMD ["node", "dist/index.js"]
