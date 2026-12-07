#!/usr/bin/env bash
set -euo pipefail

script="$(cd "$(dirname "$0")/.." && pwd)/staging.sh"
sha="0123456789abcdef0123456789abcdef01234567"
workflow="$(cd "$(dirname "$0")/../.." && pwd)/.github/workflows/staging.yml"
grep -Fq 'branch=main&event=push&head_sha=$GITHUB_SHA&per_page=1' "$workflow"
grep -Fq '.workflow_runs | length == 1' "$workflow"
grep -Fq '.[0].head_sha == env.GITHUB_SHA' "$workflow"
grep -Fq '.[0].status == "completed"' "$workflow"
grep -Fq '.[0].conclusion == "success"' "$workflow"
grep -Fq 'push_image_and_get_digest "$api_image"' "$workflow"
grep -Fq 'push_image_and_get_digest "$web_image"' "$workflow"
grep -Fq 'api_image_with_digest="${api_image}@${api_digest}"' "$workflow"
grep -Fq 'web_image_with_digest="${web_image}@${web_digest}"' "$workflow"

ci="$(cd "$(dirname "$0")/../.." && pwd)/.github/workflows/ci.yml"
grep -A1 -Fx 'permissions:' "$ci" | grep -Fxq '  contents: read'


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

base="ghcr.io/example/online-exam-v1"

api_digest="sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
web_digest="sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
api_image="$base-api:$sha@$api_digest"
web_image="$base-web:$sha@$web_digest"

bash "$script" --validate-images "$api_image" "$web_image" >/dev/null

if bash "$script" --validate-images "$api_image" "$base-web:ffffffffffffffffffffffffffffffffffffffff@$web_digest" >/dev/null 2>&1; then
  echo "Expected mismatched image commit SHAs to be rejected" >&2
  exit 1
fi

if bash "$script" --validate-images "$base-api:$sha" "$base-web:$sha" >/dev/null 2>&1; then
  echo "Expected tag-only image references without digests to be rejected" >&2
  exit 1
fi

if bash "$script" --validate-images "$base-api:latest@$api_digest" "$base-web:latest@$web_digest" >/dev/null 2>&1; then
  echo "Expected mutable image tags to be rejected" >&2
  exit 1
fi

if bash "$script" --validate-images "$base-api:$sha@sha256:bad" "$web_image" >/dev/null 2>&1; then
  echo "Expected malformed image digests to be rejected" >&2
  exit 1
fi

if bash "$script" --validate-images "ghcr.io/example/another-api:$sha@$api_digest" "$web_image" >/dev/null 2>&1; then
  echo "Expected images from different repositories to be rejected" >&2
  exit 1
fi

echo "Staging image contract checks passed."
