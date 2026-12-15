# Build from the repository root: docker build -f apps/web/Dockerfile .
FROM node:26.15-alpine AS build
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global "$(node -p "require('./package.json').packageManager")"
RUN --mount=type=cache,id=pnpm,target=/pnpm-store pnpm fetch --store-dir /pnpm-store
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
  pnpm install --offline --frozen-lockfile --store-dir /pnpm-store --filter @obdeck/web... \
  && pnpm --filter @obdeck/web build

FROM nginxinc/nginx-unprivileged:1.31-alpine
COPY infra/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
