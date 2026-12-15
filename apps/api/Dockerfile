# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM node:26.15-alpine AS build
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global "$(node -p "require('./package.json').packageManager")"
RUN --mount=type=cache,id=pnpm,target=/pnpm-store pnpm fetch --store-dir /pnpm-store
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
  pnpm install --offline --frozen-lockfile --store-dir /pnpm-store --filter @obdeck/api... \
  && pnpm --filter @obdeck/api build \
  && rm -rf node_modules apps/*/node_modules packages/*/node_modules \
  && pnpm install --prod --offline --frozen-lockfile --store-dir /pnpm-store --filter @obdeck/api

FROM node:26.15-alpine
ENV NODE_ENV=production
WORKDIR /repo/apps/api
# pnpm links packages into the folder at the root, so the layout stays as it is.
COPY --from=build /repo/node_modules /repo/node_modules
COPY --from=build /repo/apps/api/node_modules ./node_modules
COPY --from=build /repo/apps/api/package.json ./
COPY --from=build /repo/apps/api/drizzle ./drizzle
COPY --from=build /repo/apps/api/dist ./dist
# Numeric, so Kubernetes can verify that it is not root.
USER 1000
EXPOSE 3000
CMD ["node", "--enable-source-maps", "dist/main.js"]
