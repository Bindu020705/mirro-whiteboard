FROM node:22-alpine AS base
RUN npm install -g pnpm@12.30.1
WORKDIR /app
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages/config/package.json ./packages/config/
COPY packages/shared/package.json ./packages/shared/
COPY apps/realtime/package.json ./apps/realtime/
RUN pnpm install --prod=false --filter @mirro/realtime... --frozen-lockfile=false --allow-build esbuild,!mongodb-memory-server
COPY packages/config ./packages/config
COPY packages/shared ./packages/shared
COPY apps/realtime ./apps/realtime
RUN pnpm --filter @mirro/shared build && pnpm --filter @mirro/realtime build
EXPOSE 1234
CMD ["node", "apps/realtime/dist/index.js"]
