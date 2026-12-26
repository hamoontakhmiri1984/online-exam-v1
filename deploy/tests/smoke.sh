#!/usr/bin/env bash
# Isolated CI only: real TLS proxy, PostgreSQL, Redis, encryption and restore.
# S3 transport is a local stub; no real provider/payment/email is contacted.
set -euo pipefail
cd "$(dirname "$0")/../.."
test_root=$(mktemp -d)
export API_IMAGE=online-exam-api:ci WEB_IMAGE=online-exam-web:ci
export SERVER_ENV_FILE="$test_root/server.env" TLS_DIR="$test_root/tls"
export COMPOSE_ENV_FILE="$test_root/compose.env" OPS_STATE_DIR="$test_root/state"
export POSTGRES_PASSWORD=ci-only-private-pg REDIS_PASSWORD=ci-only-private-cache
export BACKUP_S3_URI=s3://ci-backup/archive
SMOKE_COMPOSE_FILE=deploy/compose.production.yml
dc() { docker compose --project-name online-exam --env-file "$COMPOSE_ENV_FILE" -f "$SMOKE_COMPOSE_FILE" "$@"; }
cleanup() { dc logs --tail 30 api web || true; dc down --volumes || true; }
trap cleanup EXIT
mkdir -p "$TLS_DIR" "$OPS_STATE_DIR" "$test_root/bin"
touch "$COMPOSE_ENV_FILE"

# Avoid collisions with runner services already bound to the production ports.
readarray -t smoke_ports < <(python3 - <<'PY'
import socket
def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]
http_port = free_port()
https_port = free_port()
while https_port == http_port:
    https_port = free_port()
print(http_port)
print(https_port)
PY
)
SMOKE_HTTP_PORT="${smoke_ports[0]}"
SMOKE_HTTPS_PORT="${smoke_ports[1]}"
cp deploy/compose.production.yml "$test_root/compose.smoke.yml"
SMOKE_COMPOSE_FILE="$test_root/compose.smoke.yml"
python3 - "$SMOKE_COMPOSE_FILE" "$SMOKE_HTTP_PORT" "$SMOKE_HTTPS_PORT" <<'PY'
import sys
from pathlib import Path
path = Path(sys.argv[1])
content = path.read_text()
original = 'ports: ["80:8080", "443:8443"]'
replacement = f'ports: ["127.0.0.1:{sys.argv[2]}:8080", "127.0.0.1:{sys.argv[3]}:8443"]'
if content.count(original) != 1:
    raise SystemExit("Expected exactly one production web port mapping")
path.write_text(content.replace(original, replacement))
PY
export SMOKE_COMPOSE_FILE SMOKE_HTTP_PORT SMOKE_HTTPS_PORT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost -addext subjectAltName=DNS:localhost -keyout "$TLS_DIR/privkey.pem" -out "$TLS_DIR/fullchain.pem" 2>/dev/null
chmod 644 "$TLS_DIR/privkey.pem"
python3 - <<'PY'
import os, secrets
from pathlib import Path
values = dict(NODE_ENV="production", DATABASE_URL="postgresql://examuser:ci-only-private-pg@postgres:5432/examdb?connection_limit=20&pool_timeout=10",
    REDIS_URL="redis://:ci-only-private-cache@redis:6379", UV_THREADPOOL_SIZE="8", JWT_ACCESS_SECRET=secrets.token_hex(32),
    JWT_REFRESH_SECRET=secrets.token_hex(32), JWT_RESET_SECRET=secrets.token_hex(32), CLIENT_URL="https://exam.ci-domain.ir", SERVER_URL="https://exam.ci-domain.ir/api",
    OTP_EMAIL_FROM="ci@ci-domain.ir", ZARINPAL_SANDBOX="false", ZARINPAL_MERCHANT_ID="ci-not-a-real-merchant",
    S3_ACCESS_KEY_ID="ci-not-real", S3_SECRET_ACCESS_KEY="ci-not-real", S3_ENDPOINT="https://storage.invalid",
    METRICS_TOKEN="ci-private-metrics-token-not-real")
Path(os.environ["SERVER_ENV_FILE"]).write_text("\n".join(f"{k}={v}" for k,v in values.items()) + "\n")
PY
dc config --quiet
# Exercise the exact Nginx/TLS preflight used by the staging deploy script.
docker run --rm --network bridge --add-host api:host-gateway \
  --volume "$TLS_DIR:/etc/nginx/tls:ro" \
  --entrypoint nginx "$WEB_IMAGE" -t
dc up -d --wait postgres redis redis-replica
# The replica is a read-only standby; it must actually follow the primary.
dc exec -T redis-replica sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli info replication | grep -q "^role:slave"'
dc run --rm migrate
# Rebuild the indexes concurrently in this disposable database to exercise
# the same standalone preparation path used by staging before migrations.
dc exec -T postgres psql -U examuser -d examdb -v ON_ERROR_STOP=1 -c 'DROP INDEX IF EXISTS "notifications_userId_createdAt_idx"; DROP INDEX IF EXISTS "exam_attempts_expiresAt_unfinished_idx";'
dc run --rm --entrypoint node migrate scripts/prepare-concurrency-indexes.cjs
dc up -d --wait --wait-timeout 180 api web

assert_csp_report_only() {
  local headers_file="$1"
  if ! grep -qiE '^Content-Security-Policy-Report-Only:' "$headers_file"; then
    echo "Missing Content-Security-Policy-Report-Only header in $headers_file" >&2
    return 1
  fi
}

test "$(curl --silent --output /dev/null --write-out '%{http_code}' "http://localhost:${SMOKE_HTTP_PORT}/")" = 308
curl --silent --dump-header "$test_root/redirect.headers" --output /dev/null "http://localhost:${SMOKE_HTTP_PORT}/"
grep -qiE '^Location:[[:space:]]*https://localhost/' "$test_root/redirect.headers"
curl --fail --silent --cacert "$TLS_DIR/fullchain.pem" -D "$test_root/api.headers" -o "$test_root/api-health.json" "https://localhost:${SMOKE_HTTPS_PORT}/api/health"
grep -q '"status":"ok"' "$test_root/api-health.json"
assert_csp_report_only "$test_root/api.headers"
# Generic API JSON is capped at 1 MiB by Nginx before it reaches Express.
python3 - "$test_root/oversized-api.json" <<'PY'
import json, sys
from pathlib import Path
Path(sys.argv[1]).write_text(json.dumps({"payload": "x" * (2 * 1024 * 1024)}))
PY
oversized_api_status=$(curl --silent --show-error --cacert "$TLS_DIR/fullchain.pem" -H 'Content-Type: application/json' --data-binary "@$test_root/oversized-api.json" -o /dev/null -w '%{http_code}' "https://localhost:${SMOKE_HTTPS_PORT}/api/")
test "$oversized_api_status" = 413

# A 5 MiB multipart body must pass Nginx's 6 MiB avatar envelope limit.
# The unauthenticated API then returns 401 before Multer validates this test payload.
dd if=/dev/zero of="$test_root/avatar-5m.bin" bs=1M count=5 status=none
avatar_upload_status=$(curl --silent --show-error --cacert "$TLS_DIR/fullchain.pem" -F "file=@$test_root/avatar-5m.bin;filename=probe.png;type=image/png" -o /dev/null -w '%{http_code}' "https://localhost:${SMOKE_HTTPS_PORT}/api/auth/me/avatar")
test "$avatar_upload_status" = 401
curl --fail --silent --cacert "$TLS_DIR/fullchain.pem" -D "$test_root/index.headers" -o "$test_root/index.html" https://localhost:${SMOKE_HTTPS_PORT}/
grep -qiE '^Cache-Control:[[:space:]]*no-cache' "$test_root/index.headers"
assert_csp_report_only "$test_root/index.headers"
grep -q '<div id="root">' "$test_root/index.html"
grep -q '<script src="/theme-init.js"></script>' "$test_root/index.html"
asset_path=$(grep -oE '/assets/[^"]+\.(js|css)' "$test_root/index.html" | head -n1)
test -n "$asset_path"
curl --fail --silent --cacert "$TLS_DIR/fullchain.pem" -D "$test_root/asset.headers" -o /dev/null "https://localhost:${SMOKE_HTTPS_PORT}$asset_path"
grep -qiE '^Cache-Control:[[:space:]]*public, max-age=31536000, immutable' "$test_root/asset.headers"
assert_csp_report_only "$test_root/asset.headers"
test "$(curl --silent --cacert "$TLS_DIR/fullchain.pem" -o /dev/null -w '%{http_code}' https://localhost:${SMOKE_HTTPS_PORT}/assets/not-found.js)" = 404

for endpoint in /metrics /api/metrics /api/metrics/ /api/METRICS; do
  status=$(curl --silent --cacert "$TLS_DIR/fullchain.pem" -D "$test_root/metrics.headers" -o /dev/null -w '%{http_code}' "https://localhost:${SMOKE_HTTPS_PORT}$endpoint")
  test "$status" = 404
  assert_csp_report_only "$test_root/metrics.headers"
done

test "$(curl --silent --cacert "$TLS_DIR/fullchain.pem" -X POST -o /dev/null -w '%{http_code}' https://localhost:${SMOKE_HTTPS_PORT}/api/auth/refresh)" = 403
curl --fail --silent --cacert "$TLS_DIR/fullchain.pem" -D "$test_root/headers" -X POST -H 'Origin: https://exam.ci-domain.ir' https://localhost:${SMOKE_HTTPS_PORT}/api/auth/logout > /dev/null
grep -qi 'Path=/api/auth' "$test_root/headers"
grep -qiF 'Strict-Transport-Security: max-age=31536000; includeSubDomains' "$test_root/headers"

# Verify CSP inheritance for the two exact upload locations and Socket.IO.
for upload in video attachment; do
  curl --silent --show-error --cacert "$TLS_DIR/fullchain.pem" \
    -D "$test_root/upload-$upload.headers" -o /dev/null -X POST \
    "https://localhost:${SMOKE_HTTPS_PORT}/api/uploads/$upload"
  assert_csp_report_only "$test_root/upload-$upload.headers"
done
curl --fail --silent --cacert "$TLS_DIR/fullchain.pem" \
  -D "$test_root/socket.headers" -o "$test_root/socket.body" \
  "https://localhost:${SMOKE_HTTPS_PORT}/socket.io/?EIO=4&transport=polling"
grep -q '"sid"' "$test_root/socket.body"
assert_csp_report_only "$test_root/socket.headers"

# No service except web may publish a port.
python3 - <<'PY'
import json, os, subprocess
args = ['docker','compose','--env-file',os.environ['COMPOSE_ENV_FILE'],'-f',os.environ['SMOKE_COMPOSE_FILE'],'config','--format','json']
services = json.loads(subprocess.check_output(args))['services']
assert all(not v.get('ports') for k,v in services.items() if k != 'web')
PY
age-keygen -o "$test_root/identity" 2>/dev/null
export AGE_RECIPIENT
AGE_RECIPIENT=$(age-keygen -y "$test_root/identity")
dc exec -T postgres psql -U examuser -d examdb -v ON_ERROR_STOP=1 -c "CREATE TABLE backup_probe(value text); INSERT INTO backup_probe VALUES ('restored-row');"
# Stub only the external upload transport; dump, age and restore are real.
cat > "$test_root/bin/aws" <<'PY'
#!/usr/bin/env python3
import os, shutil, sys
from pathlib import Path
assert sys.argv[1:3] == ['s3','cp']
shutil.copyfile(sys.argv[3], Path(os.environ['OPS_STATE_DIR']) / 'remote.dump.age')
PY
chmod +x "$test_root/bin/aws"
PATH="$test_root/bin:$PATH" python3 deploy/ops.py backup
test -s "$OPS_STATE_DIR/backup-success"
dc exec -T postgres createdb -U examuser restore_check
age -d -i "$test_root/identity" "$OPS_STATE_DIR/remote.dump.age" | dc exec -T postgres pg_restore --exit-on-error --no-owner --no-acl -U examuser -d restore_check
dc exec -T postgres psql -U examuser -d restore_check -tAc 'SELECT count(*) FROM "_prisma_migrations"' | grep -Eq '^[1-9][0-9]*$'
dc exec -T postgres psql -U examuser -d restore_check -tAc 'SELECT value FROM backup_probe' | grep -qx restored-row
echo 'Production proxy and encrypted backup restore smoke passed'
