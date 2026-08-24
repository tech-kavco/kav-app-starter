# Single image for the whole monorepo — one Railway service serves the API
# and the built web SPA together (see README.md > Deploying).
FROM oven/bun:1.3-slim

WORKDIR /app

COPY . .
RUN bun install --frozen-lockfile
RUN bun run build

ENV NODE_ENV=production
EXPOSE 3000

# `bun run start` (root script) resolves relative to cwd, so migrate needs
# apps/api as cwd too — same as bun --filter runs it locally — otherwise
# drizzle's migrationsFolder path resolves against the wrong directory.
CMD ["sh", "-c", "cd apps/api && bun run src/db/migrate.ts && cd /app && bun run start"]
