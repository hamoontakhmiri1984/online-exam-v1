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

ci="$(cd "$(dirname "$0")/../.." && pwd)/.github/workflows/ci.yml"
grep -A1 -Fx 'permissions:' "$ci" | grep -Fxq '  contents: read'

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
