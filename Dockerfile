# Backend image. Build from the repository root.
FROM node:26-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/package.json
COPY client/package.json client/package.json
COPY vendor/xlsx-0.20.3.tgz vendor/xlsx-0.20.3.tgz
COPY vendor/xlsx-0.20.3.tgz.sha512 vendor/xlsx-0.20.3.tgz.sha512
COPY scripts/verify-vendored-xlsx.cjs scripts/verify-vendored-xlsx.cjs
COPY server/prisma server/prisma
RUN node scripts/verify-vendored-xlsx.cjs && npm ci --workspace server --include-workspace-root
COPY server/ server/
RUN npm run build -w server
RUN npm prune --omit=dev --workspace server --include-workspace-root --ignore-scripts

FROM node:26-bookworm-slim
# Set before Node starts; Compose keeps the same value explicit for production.
ENV UV_THREADPOOL_SIZE=8
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server/package.json ./server/package.json
COPY --from=build /app/client/package.json ./client/package.json
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/server/prisma ./server/prisma
COPY --from=build /app/server/scripts/prepare-concurrency-indexes.cjs ./server/scripts/prepare-concurrency-indexes.cjs
USER node
WORKDIR /app/server
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=6s --start-period=30s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health',{signal:AbortSignal.timeout(5000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]
