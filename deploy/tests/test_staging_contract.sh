#!/usr/bin/env bash
set -euo pipefail

script="$(cd "$(dirname "$0")/.." && pwd)/staging.sh"
sha="0123456789abcdef0123456789abcdef01234567"
base="ghcr.io/example/online-exam-v1"
api_digest="$base-api@sha256:$(printf 'a%.0s' {1..64})"
web_digest="$base-web@sha256:$(printf 'b%.0s' {1..64})"
workflow="$(cd "$(dirname "$0")/../.." && pwd)/.github/workflows/staging.yml"
grep -Fq 'branch=main&event=push&head_sha=$GITHUB_SHA&per_page=1' "$workflow"
grep -Fq '.workflow_runs | length == 1' "$workflow"
grep -Fq '.[0].head_sha == env.GITHUB_SHA' "$workflow"
grep -Fq '.[0].status == "completed"' "$workflow"
grep -Fq '.[0].conclusion == "success"' "$workflow"
grep -Fq 'readonly staging_runtime_env=(--env NODE_ENV=production --env DEPLOYMENT_ENV=staging --env TRUST_PROXY=1)' "$script"
grep -Fq 'echo "api_digest=$api_digest" >> "$GITHUB_OUTPUT"' "$workflow"
grep -Fq 'echo "web_digest=$web_digest" >> "$GITHUB_OUTPUT"' "$workflow"
grep -Fq 'STAGING_API_IMAGE: ${{ steps.publish_images.outputs.api_digest }}' "$workflow"
grep -Fq 'STAGING_WEB_IMAGE: ${{ steps.publish_images.outputs.web_digest }}' "$workflow"
grep -Fq 'STAGING_COMMIT_SHA: ${{ github.sha }}' "$workflow"
grep -Fq 'grep -Fx "$api_image"' "$script"
grep -Fq 'grep -Fx "$web_image"' "$script"
grep -Fq 'docker pull "$api_image"' "$script"
grep -Fq 'docker pull "$web_image"' "$script"

ci="$(cd "$(dirname "$0")/../.." && pwd)/.github/workflows/ci.yml"
grep -A1 -Fx 'permissions:' "$ci" | grep -Fxq '  contents: read'

# Keep CSP in report-only mode until real browser violations have been reviewed.
root="$(cd "$(dirname "$0")/../.." && pwd)"
nginx_config="$root/deploy/nginx.production.conf"
production_compose="$root/deploy/compose.production.yml"
grep -Fq '    DEPLOYMENT_ENV: production' "$production_compose" || {
  echo "Production Compose must override any staging deployment identity" >&2
  exit 1
}
client_index="$root/client/index.html"

# Pin the one-year HSTS policy and require explicit opt-in before enabling preload.
expected_hsts='        add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;'
actual_hsts="$(grep -F 'add_header Strict-Transport-Security' "$nginx_config" || true)"
if [[ "$actual_hsts" != "$expected_hsts" ]]; then
  echo "HSTS must include subdomains without enabling preload" >&2
  exit 1
fi
grep -Fq 'add_header Content-Security-Policy-Report-Only' "$nginx_config"
# Express trusts exactly the one Nginx proxy, which must overwrite client-supplied IP headers.
grep -Fq 'proxy_set_header X-Forwarded-For $remote_addr;' "$nginx_config"
grep -Fq 'proxy_set_header X-Real-IP $remote_addr;' "$nginx_config"
grep -Fq "default-src 'self'" "$nginx_config"
grep -Fq "base-uri 'self'" "$nginx_config"
grep -Fq "object-src 'none'" "$nginx_config"
grep -Fq "frame-ancestors 'none'" "$nginx_config"
grep -Fq "form-action 'self'" "$nginx_config"
grep -Fq "style-src-attr 'none';" "$nginx_config"
grep -Fq 'map $host $csp_s3_origins {' "$nginx_config"
map_default_count="$(sed -n '/map \$host \$csp_s3_origins {/,/^[[:space:]]*}/p' "$nginx_config" | grep -Ec '^[[:space:]]*default "[^"]*";$' || true)"
if [[ "$map_default_count" -ne 1 ]]; then
  echo "CSP must define exactly one S3 origin list" >&2
  exit 1
fi
s3_origins="$(sed -n '/map \$host \$csp_s3_origins {/,/^[[:space:]]*}/s/^[[:space:]]*default "\([^"]*\)";$/\1/p' "$nginx_config")"
for s3_origin in $s3_origins; do
  if [[ ! "$s3_origin" =~ ^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?$ ]]; then
    echo "S3 CSP entries must be exact HTTPS origins without paths or wildcards" >&2
    exit 1
  fi
done
if grep -Eq 'replace-with-s3|https://[^[:space:]]*\.invalid' "$nginx_config"; then
  echo "CSP must not ship placeholder or invalid storage origins" >&2
  exit 1
fi
# Pin every source directive used by the SPA and Google Sign-In.
grep -Fq "script-src 'self' https://accounts.google.com/gsi/client;" "$nginx_config"
grep -Fq "style-src 'self' https://accounts.google.com/gsi/style;" "$nginx_config"
grep -Fq "font-src 'self';" "$nginx_config"
grep -Fq "img-src 'self' data: \$csp_s3_origins;" "$nginx_config"
grep -Fq "media-src 'self' \$csp_s3_origins;" "$nginx_config"
grep -Fq "frame-src https://accounts.google.com/gsi/ https://www.youtube.com/embed/ https://www.aparat.com/video/embed/;" "$nginx_config"
if grep -Fq 'frame-src https://accounts.google.com/gsi/ https://www.youtube.com https://www.aparat.com $csp_s3_origins;' "$nginx_config" ||
   grep -Eq 'frame-src[^;]*https:([;[:space:]]|$)' "$nginx_config"; then
  echo "S3 origins must not be allowed as iframe sources" >&2
  exit 1
fi
grep -Fq "connect-src 'self' wss://\$host https://accounts.google.com/gsi/" "$nginx_config"
# Compare the complete policy, so no wildcard or unreviewed source can be appended.
expected_csp="default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; "
expected_csp+="script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' https://accounts.google.com/gsi/style; style-src-attr 'none'; font-src 'self'; "
expected_csp+="img-src 'self' data: \$csp_s3_origins; media-src 'self' \$csp_s3_origins; "
expected_csp+="frame-src https://accounts.google.com/gsi/ https://www.youtube.com/embed/ https://www.aparat.com/video/embed/; "
expected_csp+="connect-src 'self' wss://\$host https://accounts.google.com/gsi/"
if ! grep -Fq "add_header Content-Security-Policy-Report-Only \"$expected_csp\" always;" "$nginx_config"; then
  echo "CSP must match the complete reviewed source allowlist" >&2
  exit 1
fi
if grep -Fq "'unsafe-eval'" "$nginx_config" ||
   grep -Eq "(script-src|style-src)(-attr|-elem)?[^;]*'unsafe-inline'" "$nginx_config"; then
  echo "CSP must not allow unsafe-eval or inline scripts/styles" >&2
  exit 1
fi
grep -Fq '<script src="/theme-init.js"></script>' "$client_index"
test -s "$root/client/public/theme-init.js"
if grep -Eq 'fonts\.googleapis\.com|fonts\.gstatic\.com' "$client_index"; then
  echo "The production shell must use the self-hosted Vazirmatn font" >&2
  exit 1
fi

# Nginx body limits are small by default and raised only for real Multer routes.
python3 - "$nginx_config" <<'PY'
import re
import sys
from pathlib import Path

config = Path(sys.argv[1]).read_text()

def extract_block_at(start: int) -> str:
    opening = config.index("{", start)
    depth = 0
    for index in range(opening, len(config)):
        if config[index] == "{":
            depth += 1
        elif config[index] == "}":
            depth -= 1
            if depth == 0:
                return config[opening + 1:index]
    raise SystemExit("Unclosed Nginx block")

def extract_block(marker: str) -> str:
    return extract_block_at(config.index(marker))

api_listen = config.index("listen 8443 ssl;")
api_server_start = config.rfind("server {", 0, api_listen)
api_server = extract_block_at(api_server_start)
default_limits = re.findall(
    r"(?m)^ {8}client_max_body_size ([^;]+);$", api_server
)
if default_limits != ["1m"]:
    raise SystemExit(
        f"Expected one server-level 1m request limit, got {default_limits}"
    )

upload_limits = {
    "location = /api/uploads/video {": "501m",
    "location = /api/uploads/attachment {": "21m",
    "location = /api/auth/me/avatar {": "6m",
    "location ~ ^/api/cms/admin/[^/]+/image$ {": "6m",
    "location ~ ^/api/blog/admin/[^/]+/cover$ {": "6m",
    "location ~ ^/api/banks/[^/]+/questions/import-excel$ {": "11m",
}
for marker, expected in upload_limits.items():
    block = extract_block(marker)
    actual = re.findall(
        r"(?m)^\s*client_max_body_size ([^;]+);$", block
    )
    if actual != [expected]:
        raise SystemExit(
            f"{marker} must have exactly client_max_body_size {expected}; got {actual}"
        )

all_limits = re.findall(
    r"(?m)^\s*client_max_body_size ([^;]+);$", config
)
expected_all = ["1m", "501m", "21m", "6m", "6m", "6m", "11m"]
if sorted(all_limits) != sorted(expected_all):
    raise SystemExit(
        f"Unexpected Nginx request-body limits: {all_limits}"
    )

video_block = extract_block("location = /api/uploads/video {")
attachment_block = extract_block("location = /api/uploads/attachment {")
if "proxy_request_buffering off;" not in video_block:
    raise SystemExit("Video upload must keep proxy_request_buffering off")
if "proxy_request_buffering off;" not in attachment_block:
    raise SystemExit("Attachment upload must keep proxy_request_buffering off")
if len(re.findall(r"(?m)^\s*proxy_request_buffering off;$", config)) != 2:
    raise SystemExit("proxy_request_buffering off must remain only on video and attachment")
for marker in list(upload_limits)[2:]:
    if "proxy_request_buffering off;" in extract_block(marker):
        raise SystemExit(f"Do not disable proxy request buffering in {marker}")

for marker in (
    "location ~ ^/api/cms/admin/[^/]+/image$ {",
    "location ~ ^/api/blog/admin/[^/]+/cover$ {",
    "location ~ ^/api/banks/[^/]+/questions/import-excel$ {",
):
    block = extract_block(marker)
    if "rewrite ^/api(/.*)$ $1 break;" not in block:
        raise SystemExit(f"{marker} must strip /api before proxying")
    if "proxy_pass http://backend;" not in block:
        raise SystemExit(f"{marker} must proxy the rewritten backend URI")

# General API throttling must use the shared IP zone, with a broad burst and exam-path bypass.
zone_directives = re.findall(
    r"(?m)^ {4}limit_req_zone \$binary_remote_addr zone=api_general:10m rate=30r/s;$",
    config,
)
if len(zone_directives) != 1:
    raise SystemExit("Expected one $binary_remote_addr API rate-limit zone")

limit_directives = re.findall(
    r"(?m)^ {12}limit_req zone=api_general burst=1000 nodelay;$", config
)
if len(limit_directives) != 7:
    raise SystemExit(
        f"Expected generic API plus six explicit API locations to be throttled, got {len(limit_directives)}"
    )

api_limit_locations = (
    "location = /api/uploads/video {",
    "location = /api/uploads/attachment {",
    "location = /api/auth/me/avatar {",
    "location ~ ^/api/cms/admin/[^/]+/image$ {",
    "location ~ ^/api/blog/admin/[^/]+/cover$ {",
    "location ~ ^/api/banks/[^/]+/questions/import-excel$ {",
    "location /api/ {",
)
for marker in api_limit_locations:
    if "limit_req zone=api_general burst=1000 nodelay;" not in extract_block(marker):
        raise SystemExit(f"{marker} must use the general API rate-limit zone")

attempt_block = extract_block(
    "location ~ ^/api/exams/[^/]+/attempts(?:/|$) {"
)
if "limit_req " in attempt_block:
    raise SystemExit("Exam attempt routes must bypass Nginx's shared-IP rate limit")
if "rewrite ^/api(/.*)$ $1 break;" not in attempt_block:
    raise SystemExit("Exam attempt bypass must strip the external /api prefix")
if "proxy_pass http://backend;" not in attempt_block:
    raise SystemExit("Exam attempt bypass must preserve the rewritten backend URI")

if "limit_req_status 429;" not in api_server:
    raise SystemExit("Nginx API rate limiting must return HTTP 429")
if "error_page 429 = @api_rate_limited;" not in api_server:
    raise SystemExit("Nginx 429 responses must use the standard JSON handler")
rate_limited_block = extract_block("location @api_rate_limited {")
if "default_type application/json;" not in rate_limited_block or not re.search(
    r"""return 429 '\{"code":"TOO_MANY_REQUESTS","error":"[^']+"\}';""",
    rate_limited_block,
):
    raise SystemExit("Nginx throttling response must be standard JSON with TOO_MANY_REQUESTS")

print("Nginx per-route request-body limits passed.")
PY

# Only public published blog/CMS reads receive a short shared-cache lifetime.
grep -Fq "public, max-age=60, stale-while-revalidate=30" "$root/server/src/routes/blog/blog.routes.ts"
grep -Fq "public, max-age=60, stale-while-revalidate=30" "$root/server/src/routes/cms.ts"

workflow_dir="$(cd "$(dirname "$0")/../../.github/workflows" && pwd)"
for workflow_file in "$workflow_dir"/*.yml; do
  while IFS= read -r action_line; do
    [[ "$action_line" =~ ^[[:space:]]*uses:[[:space:]]*actions/[^[:space:]@]+@[0-9a-f]{40}[[:space:]]+#.*$ ]] || {
      echo "Workflow action is not pinned to a full commit SHA: $action_line" >&2
      exit 1
    }
  done < <(grep -E '^[[:space:]]*uses:[[:space:]]*actions/' "$workflow_file")
done

# Checkout must not leave the workflow token in the local Git config.
for workflow_file in "$workflow_dir"/*.yml; do
  awk '
    /^[[:space:]]*-[[:space:]]+uses: actions\/checkout@/ {
      if (in_checkout && !credentials_disabled) failed = 1
      in_checkout = 1
      credentials_disabled = 0
      next
    }
    in_checkout && /^[[:space:]]*-[[:space:]]+/ {
      if (!credentials_disabled) failed = 1
      in_checkout = 0
    }
    in_checkout && /^[[:space:]]*persist-credentials:[[:space:]]*false[[:space:]]*(#.*)?$/ {
      credentials_disabled = 1
    }
    END {
      if (in_checkout && !credentials_disabled) failed = 1
      exit failed
    }
  ' "$workflow_file" || {
    echo "Checkout must set persist-credentials: false: $workflow_file" >&2
    exit 1
  }
done

# Keep the runtime and the full CI test environment on the same supported Node LTS.
grep -Fq 'FROM node:26-bookworm-slim AS build' "$root/Dockerfile"
grep -Fq 'FROM node:26-bookworm-slim' "$root/Dockerfile"
grep -Fq 'FROM node:26-bookworm-slim AS build' "$root/deploy/Web.Dockerfile"
[[ "$(grep -c 'node-version: 26' "$ci")" -eq 2 ]]

# All operational image executions use the exact digest references captured by CI.
grep -Fq "docker image inspect --format" "$script"
grep -Fq 'API image digest: $api_digest' "$script"
grep -Fq 'Web image digest: $web_digest' "$script"
grep -Fq 'Commit SHA: $commit_sha' "$script"
grep -Fq -- '--entrypoint nginx "$web_digest" -t' "$script"
grep -Fq -- '--env-file "$DEPLOY_ENV_FILE" "${staging_runtime_env[@]}" "$api_digest" npx --no-install prisma migrate deploy' "$script"
grep -Fq -- '--env-file "$DEPLOY_ENV_FILE" "${staging_runtime_env[@]}" "$api_digest" >/dev/null' "$script"
grep -Fq -- '  "$web_digest" >/dev/null' "$script"

bash "$script" --validate-images "$api_digest" "$web_digest" "$sha" >/dev/null

if bash "$script" --validate-images "$api_digest" "$web_digest" invalid-sha >/dev/null 2>&1; then
  echo "Expected invalid commit SHA to be rejected" >&2
  exit 1
fi

if bash "$script" --validate-images "$base-api:latest" "$base-web:latest" "$sha" >/dev/null 2>&1; then
  echo "Expected mutable image tags to be rejected" >&2
  exit 1
fi

if bash "$script" --validate-images "$base-api@sha256:$(printf 'a%.0s' {1..63})" "$web_digest" "$sha" >/dev/null 2>&1; then
  echo "Expected incomplete image digests to be rejected" >&2
  exit 1
fi

if bash "$script" --validate-images "ghcr.io/example/another-api@sha256:$(printf 'a%.0s' {1..64})" "$web_digest" "$sha" >/dev/null 2>&1; then
  echo "Expected images from different repositories to be rejected" >&2
  exit 1
fi

echo "Staging image contract checks passed."
