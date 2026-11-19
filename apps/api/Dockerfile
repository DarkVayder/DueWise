# Portable container for the Duewise API (any free container host).
# Build from the repository root:  docker build -f apps/api/Dockerfile -t duewise-api .
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @duewise/shared --workspace @duewise/api --include-workspace-root
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @duewise/shared && npm run build -w @duewise/api

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=build /repo /repo
RUN npm prune --omit=dev --workspace @duewise/shared --workspace @duewise/api --include-workspace-root \
  && addgroup -S duewise && adduser -S duewise -G duewise
USER duewise
WORKDIR /repo/apps/api
EXPOSE 4000
# Apply pending migrations, then start. DATABASE_URL / DIRECT_URL etc. come from the environment.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
