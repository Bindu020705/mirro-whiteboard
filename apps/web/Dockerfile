# Stage 1: Build the Vite SPA bundle
FROM node:22-alpine AS builder
RUN npm install -g pnpm@12.30.1
WORKDIR /app

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages/config/package.json ./packages/config/
COPY packages/shared/package.json ./packages/shared/
COPY apps/web/package.json ./apps/web/

RUN pnpm install --prod=false --filter @mirro/web... --frozen-lockfile=false --allow-build esbuild,@tailwindcss/oxide

COPY packages/config ./packages/config
COPY packages/shared ./packages/shared
COPY apps/web ./apps/web

ARG VITE_API_URL=
ARG VITE_WS_URL=
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_WS_URL=$VITE_WS_URL

RUN pnpm --filter @mirro/shared build && pnpm --filter @mirro/web build

# Stage 2: Serve static bundle via Nginx with SPA fallback and API/WS proxy
FROM nginx:1.27-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
