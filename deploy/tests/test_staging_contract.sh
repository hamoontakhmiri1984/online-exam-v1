#!/usr/bin/env bash
set -euo pipefail

script="$(cd "$(dirname "$0")/.." && pwd)/staging.sh"
sha="0123456789abcdef0123456789abcdef01234567"
workflow="$(cd "$(dirname "$0")/../.." && pwd)/.github/workflows/staging.yml"
grep -Fq 'status=completed' "$workflow"
grep -Fq '.conclusion == "success"' "$workflow"

base="ghcr.io/example/online-exam-v1"

bash "$script" --validate-images "$base-api:$sha" "$base-web:$sha" >/dev/null

if bash "$script" --validate-images "$base-api:$sha" "$base-web:ffffffffffffffffffffffffffffffffffffffff" >/dev/null 2>&1; then
  echo "Expected mismatched image SHAs to be rejected" >&2
  exit 1
fi

if bash "$script" --validate-images "$base-api:latest" "$base-web:latest" >/dev/null 2>&1; then
  echo "Expected mutable image tags to be rejected" >&2
  exit 1
fi

if bash "$script" --validate-images "ghcr.io/example/another-api:$sha" "$base-web:$sha" >/dev/null 2>&1; then
  echo "Expected images from different repositories to be rejected" >&2
  exit 1
fi

echo "Staging image contract checks passed."
