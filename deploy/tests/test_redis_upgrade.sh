#!/usr/bin/env bash
set -Eeuo pipefail

suffix="${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}-$$"
password="redis-upgrade-ci-${suffix}"
containers=()
volumes=()

cleanup() {
  for container in "${containers[@]}"; do
    docker rm -f "$container" >/dev/null 2>&1 || true
  done
  for volume in "${volumes[@]}"; do
    docker volume rm "$volume" >/dev/null 2>&1 || true
  done
}
trap cleanup EXIT

wait_for_redis() {
  local container="$1"
  for _ in $(seq 1 30); do
    if docker exec -e "REDISCLI_AUTH=$password" "$container" redis-cli --raw PING 2>/dev/null | grep -qx PONG; then
      return 0
    fi
    sleep 1
  done

  docker logs "$container" >&2 || true
  echo "Redis did not become ready: $container" >&2
  return 1
}

assert_version() {
  local container="$1"
  local expected_prefix="$2"
  local version

  version="$(
    docker exec -e "REDISCLI_AUTH=$password" "$container" redis-cli --raw INFO server |
      sed -n 's/^redis_version://p' |
      tr -d '\r'
  )"

  [[ "$version" == "$expected_prefix"* ]] || {
    echo "Expected Redis $expected_prefix on $container, got $version" >&2
    return 1
  }
}

verify_persistence_upgrade() {
  local mode="$1"
  local appendonly="$2"
  local volume="redis-upgrade-$mode-$suffix"
  local old_container="redis-upgrade-7-$mode-$suffix"
  local new_container="redis-upgrade-8-$mode-$suffix"
  local marker="redis-upgrade:$mode"
  local before_value="saved-by-7.4-$mode"
  local after_value="saved-by-8.2-$mode"
  local actual

  volumes+=("$volume")
  containers+=("$old_container" "$new_container")
  docker volume create "$volume" >/dev/null

  # Match the production persistence mode while writing data with Redis 7.4.
  docker run -d --name "$old_container" \
    --mount "type=volume,src=$volume,dst=/data" \
    redis:7.4-alpine redis-server --appendonly "$appendonly" --requirepass "$password" >/dev/null
  wait_for_redis "$old_container"
  assert_version "$old_container" "7.4."

  docker exec -e "REDISCLI_AUTH=$password" "$old_container" \
    redis-cli SET "$marker" "$before_value" >/dev/null
  docker exec -e "REDISCLI_AUTH=$password" "$old_container" redis-cli SAVE >/dev/null
  docker stop --time 20 "$old_container" >/dev/null
  docker rm "$old_container" >/dev/null

  # Reuse the exact same persistent volume with Redis 8.2.
  docker run -d --name "$new_container" \
    --mount "type=volume,src=$volume,dst=/data" \
    redis:8.2-alpine redis-server --appendonly "$appendonly" --requirepass "$password" >/dev/null
  wait_for_redis "$new_container"
  assert_version "$new_container" "8.2."

  actual="$(
    docker exec -e "REDISCLI_AUTH=$password" "$new_container" \
      redis-cli --raw GET "$marker"
  )"
  [[ "$actual" == "$before_value" ]] || {
    echo "Redis 8.2 did not restore the Redis 7.4 $mode data" >&2
    return 1
  }

  # Prove Redis 8.2 can persist new data and reload both generations.
  docker exec -e "REDISCLI_AUTH=$password" "$new_container" \
    redis-cli SET "$marker:after-upgrade" "$after_value" >/dev/null
  docker exec -e "REDISCLI_AUTH=$password" "$new_container" redis-cli SAVE >/dev/null
  docker restart "$new_container" >/dev/null
  wait_for_redis "$new_container"

  actual="$(
    docker exec -e "REDISCLI_AUTH=$password" "$new_container" \
      redis-cli --raw GET "$marker"
  )"
  [[ "$actual" == "$before_value" ]] || {
    echo "Redis 7.4 data was not retained after Redis 8.2 restart ($mode)" >&2
    return 1
  }

  actual="$(
    docker exec -e "REDISCLI_AUTH=$password" "$new_container" \
      redis-cli --raw GET "$marker:after-upgrade"
  )"
  [[ "$actual" == "$after_value" ]] || {
    echo "Redis 8.2 data was not retained after restart ($mode)" >&2
    return 1
  }

  echo "Redis 7.4 to 8.2 persistent-data upgrade passed ($mode)."
}

verify_persistence_upgrade rdb no
verify_persistence_upgrade aof yes

echo "Redis 7.4 to 8.2 persistent-data upgrade checks passed (RDB and AOF)."
