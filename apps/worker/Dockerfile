FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json ./
COPY packages/config/package.json ./packages/config/
COPY packages/shared/package.json ./packages/shared/
COPY apps/worker/package.json ./apps/worker/
RUN pnpm install --prod=false --filter @mirro/worker... --frozen-lockfile=false
COPY packages/config ./packages/config
COPY packages/shared ./packages/shared
COPY apps/worker ./apps/worker
RUN pnpm --filter @mirro/shared build && pnpm --filter @mirro/worker build
EXPOSE 4010
CMD ["node", "apps/worker/dist/index.js"]
