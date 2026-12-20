FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json client/package.json
COPY server/package.json server/package.json
COPY vendor/xlsx-0.20.3.tgz vendor/xlsx-0.20.3.tgz
COPY vendor/xlsx-0.20.3.tgz.sha512 vendor/xlsx-0.20.3.tgz.sha512
COPY scripts/verify-vendored-xlsx.cjs scripts/verify-vendored-xlsx.cjs
RUN node scripts/verify-vendored-xlsx.cjs && npm ci --workspace client --ignore-scripts
COPY client/ client/
ENV VITE_API_BASE_URL=/api
ENV VITE_SOCKET_URL=
ARG VITE_GOOGLE_CLIENT_ID=
RUN npm run build -w client

FROM nginx:stable-alpine
RUN apk add --no-cache curl
COPY deploy/nginx.production.conf /etc/nginx/nginx.conf
COPY --from=build /app/client/dist /usr/share/nginx/html
USER nginx
EXPOSE 8080 8443
HEALTHCHECK --interval=10s --timeout=6s --start-period=15s --retries=6 CMD curl --fail --silent --show-error --insecure https://127.0.0.1:8443/api/health >/dev/null || exit 1
ENTRYPOINT ["nginx", "-g", "daemon off;"]
