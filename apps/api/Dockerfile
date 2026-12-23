FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json ./
COPY packages/config/package.json ./packages/config/
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
RUN pnpm install --prod=false --filter @mirro/api... --frozen-lockfile=false
COPY packages/config ./packages/config
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api
RUN pnpm --filter @mirro/shared build && pnpm --filter @mirro/api build
EXPOSE 4000
CMD ["node", "apps/api/dist/index.js"]
