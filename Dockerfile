FROM node:24.12-bookworm-slim AS build

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@11.1.2 --activate

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/backend/package.json packages/backend/package.json
COPY packages/frontend/package.json packages/frontend/package.json
COPY packages/math-engine/package.json packages/math-engine/package.json
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm --filter @numscratch/math-engine type-check \
  && pnpm --filter frontend build \
  && pnpm --filter backend build

FROM node:24.12-bookworm-slim AS runtime

ENV NODE_ENV=production
ENV PORT=3000
ENV STATIC_ROOT=/app/packages/backend/public

WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/backend/node_modules ./packages/backend/node_modules
COPY --from=build /app/packages/backend/package.json ./packages/backend/package.json
COPY --from=build /app/packages/backend/dist ./packages/backend/dist
COPY --from=build /app/packages/backend/drizzle ./packages/backend/drizzle
COPY --from=build /app/packages/frontend/dist ./packages/backend/public

WORKDIR /app/packages/backend
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/v1/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
