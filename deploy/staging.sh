#!/usr/bin/env bash
set -Eeuo pipefail

readonly api_container="online-exam-staging-api"
readonly web_container="online-exam-staging-web"
readonly legacy_api_container="online-exam-staging"

validate_images() {
  local api_image="${1:-}"
  local web_image="${2:-}"
  local image_pattern='^ghcr[.]io/[a-z0-9._/-]+:[a-f0-9]{40}@sha256:[a-f0-9]{64}

  [[ "$api_image" =~ $image_pattern ]] || {
    echo "API image must use a full 40-character commit SHA tag" >&2
    return 1
  }
  [[ "$web_image" =~ $image_pattern ]] || {
    echo "Web image must use a full 40-character commit SHA tag" >&2
    return 1
  }
  local api_commit="${api_image#*:}"
  local web_commit="${web_image#*:}"
  api_commit="${api_commit%%@*}"
  web_commit="${web_commit%%@*}"
  [[ "$api_commit" == "$web_commit" ]] || {
    echo "API and web images must use the same commit SHA" >&2
    return 1
  }

  local api_repository="${api_image%:*}"
  local web_repository="${web_image%:*}"
  [[ "$api_repository" == *-api && "$web_repository" == *-web ]] || {
    echo "Expected separate -api and -web image repositories" >&2
    return 1
  }
  [[ "${api_repository%-api}" == "${web_repository%-web}" ]] || {
    echo "API and web images must belong to the same repository" >&2
    return 1
  }
}

if [[ "${1:-}" == "--validate-images" ]]; then
  [[ "$#" -eq 3 ]] || { echo "Usage: $0 --validate-images API_IMAGE WEB_IMAGE" >&2; exit 2; }
  validate_images "$2" "$3"
  echo "Image references are valid, use one commit SHA, and pin sha256 digests."
  exit 0
fi

api_image="${1:?Pass the immutable API image reference}"
web_image="${2:?Pass the immutable web image reference}"
validate_images "$api_image" "$web_image"

: "${DEPLOY_ENV_FILE:=/opt/online-exam/server.env}"
: "${DEPLOY_TLS_DIR:=/opt/online-exam/tls}"

[[ -f "$DEPLOY_ENV_FILE" ]] || { echo "Missing server environment file: $DEPLOY_ENV_FILE" >&2; exit 1; }
[[ -f "$DEPLOY_TLS_DIR/fullchain.pem" && -f "$DEPLOY_TLS_DIR/privkey.pem" ]] || {
  echo "TLS directory must contain fullchain.pem and privkey.pem: $DEPLOY_TLS_DIR" >&2
  exit 1
}

exec 9>/tmp/online-exam-staging.lock
flock -n 9 || { echo "Another staging deployment is running" >&2; exit 1; }

# Pull both images before changing the running deployment.
docker pull "$api_image"
docker pull "$web_image"

# Validate the proxy configuration and mounted TLS pair before migrations or downtime.
docker run --rm --network bridge --add-host api:host-gateway \
  --volume "$DEPLOY_TLS_DIR:/etc/nginx/tls:ro" \
  --entrypoint nginx "$web_image" -t

# Run schema/index preparation before replacing containers. Rollback never reverses migrations.
docker run --rm --network host --env-file "$DEPLOY_ENV_FILE" "$api_image" node scripts/prepare-concurrency-indexes.cjs
docker run --rm --network host --env-file "$DEPLOY_ENV_FILE" "$api_image" npx --no-install prisma migrate deploy

has_api=false
has_web=false
has_legacy_api=false
docker container inspect "$api_container" >/dev/null 2>&1 && has_api=true
docker container inspect "$web_container" >/dev/null 2>&1 && has_web=true
docker container inspect "$legacy_api_container" >/dev/null 2>&1 && has_legacy_api=true

if [[ "$has_legacy_api" == "true" && ( "$has_api" == "true" || "$has_web" == "true" ) ]]; then
  echo "Both legacy and split staging containers exist; inspect them before deployment." >&2
  exit 1
fi
if [[ "$has_legacy_api" != "true" && "$has_api" != "$has_web" ]]; then
  echo "Staging has only one of the split API/web containers; refusing an unsafe partial replacement." >&2
  exit 1
fi

previous_api_name=""
previous_web_name=""
if [[ "$has_legacy_api" == "true" ]]; then
  # Preserve the old single-container staging deployment during the first split rollout.
  previous_api_name="$legacy_api_container"
elif [[ "$has_api" == "true" ]]; then
  previous_api_name="$api_container"
  previous_web_name="$web_container"
fi

suffix="$(date -u +%Y%m%dT%H%M%SZ)-$$"
backup_api="${api_container}-rollback-${suffix}"
backup_web="${web_container}-rollback-${suffix}"
api_old_stopped=false
web_old_stopped=false
api_backup_created=false
web_backup_created=false
new_api_started=false
new_web_started=false

rollback_on_error() {
  local status=$?
  trap - ERR
  set +e

  if [[ "$new_web_started" == "true" ]]; then
    docker rm -f "$web_container" >/dev/null 2>&1
  fi
  if [[ "$new_api_started" == "true" ]]; then
    docker rm -f "$api_container" >/dev/null 2>&1
  fi

  if [[ "$api_backup_created" == "true" ]]; then
    docker rename "$backup_api" "$previous_api_name" &&
      docker start "$previous_api_name" >/dev/null
  elif [[ "$api_old_stopped" == "true" ]]; then
    docker start "$previous_api_name" >/dev/null
  fi

  if [[ "$web_backup_created" == "true" ]]; then
    docker rename "$backup_web" "$previous_web_name" &&
      docker start "$previous_web_name" >/dev/null
  elif [[ "$web_old_stopped" == "true" ]]; then
    docker start "$previous_web_name" >/dev/null
  fi

  echo "Staging deployment failed; the previous application containers were restored where available. Database migrations were not reversed." >&2
  exit "$status"
}
trap rollback_on_error ERR

# Stop the old web entry point before the old API to minimize inconsistent routing.
if [[ -n "$previous_web_name" ]]; then
  docker stop --time 20 "$previous_web_name" >/dev/null
  web_old_stopped=true
  docker rename "$previous_web_name" "$backup_web"
  web_backup_created=true
fi
if [[ -n "$previous_api_name" ]]; then
  docker stop --time 20 "$previous_api_name" >/dev/null
  api_old_stopped=true
  docker rename "$previous_api_name" "$backup_api"
  api_backup_created=true
fi

# Keep the existing host-network API setup so server.env can continue using host-local services.
new_api_started=true
docker run -d --name "$api_container" --restart unless-stopped --network host \
  --env-file "$DEPLOY_ENV_FILE" "$api_image" >/dev/null
wait_healthy() {
  local name="$1"
  local health state
  for _ in $(seq 1 36); do
    health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$name" 2>/dev/null || true)"
    state="$(docker inspect --format '{{.State.Status}}' "$name" 2>/dev/null || true)"
    if [[ "$state" != "running" ]]; then
      docker logs --tail 80 "$name" >&2 || true
      echo "Container did not remain running: $name" >&2
      return 1
    fi
    if [[ "$health" == "healthy" ]]; then
      return 0
    fi
    if [[ "$health" == "unhealthy" ]]; then
      docker logs --tail 80 "$name" >&2 || true
      echo "Container health check failed: $name" >&2
      return 1
    fi
    sleep 5
  done
  docker logs --tail 80 "$name" >&2 || true
  echo "Timed out waiting for a healthy container: $name" >&2
  return 1
}

wait_healthy "$api_container"

# The web container is bridged to the host API via Docker's host-gateway alias.
# Only the reverse proxy publishes public ports; the host firewall must block external access to TCP/4000.
new_web_started=true
docker run -d --name "$web_container" --restart unless-stopped \
  --read-only --tmpfs /tmp:uid=101,gid=101,mode=1770,size=64m \
  --cap-drop ALL --security-opt no-new-privileges \
  --memory 256m --pids-limit 128 --ulimit nofile=16384:16384 \
  --network bridge --add-host api:host-gateway \
  --publish 80:8080 --publish 443:8443 \
  --volume "$DEPLOY_TLS_DIR:/etc/nginx/tls:ro" \
  "$web_image" >/dev/null
wait_healthy "$web_container"

trap - ERR

# Keep the immediately previous matching pair for manual rollback. Prune older pairs only
# after the new API and web containers have both passed their Docker health checks.
if [[ "$api_backup_created" == "true" && "$web_backup_created" == "true" ]]; then
  while IFS= read -r old; do
    [[ -z "$old" || "$old" == "$backup_api" ]] || docker rm "$old" >/dev/null 2>&1 || true
  done < <(docker ps -a --filter "name=${api_container}-rollback-" --format '{{.Names}}')
  while IFS= read -r old; do
    [[ -z "$old" || "$old" == "$backup_web" ]] || docker rm "$old" >/dev/null
  done < <(docker ps -a --filter "name=${web_container}-rollback-" --format '{{.Names}}')
fi

echo "Healthy staging deployment:"
echo "  API: $api_image"
echo "  Web: $web_image"
if [[ "$api_backup_created" == "true" ]]; then
  echo "Rollback API container: $backup_api"
fi
if [[ "$web_backup_created" == "true" ]]; then
  echo "Rollback web container: $backup_web"
fi
if [[ "$api_backup_created" != "true" ]]; then
  echo "No previous staging API container was present."
fi


  [[ "$api_image" =~ $image_pattern ]] || {
    echo "API image must use a full 40-character commit SHA tag" >&2
    return 1
  }
  [[ "$web_image" =~ $image_pattern ]] || {
    echo "Web image must use a full 40-character commit SHA tag" >&2
    return 1
  }
  [[ "${api_image##*:}" == "${web_image##*:}" ]] || {
    echo "API and web images must use the same commit SHA" >&2
    return 1
  }

  local api_repository="${api_image%:*}"
  local web_repository="${web_image%:*}"
  [[ "$api_repository" == *-api && "$web_repository" == *-web ]] || {
    echo "Expected separate -api and -web image repositories" >&2
    return 1
  }
  [[ "${api_repository%-api}" == "${web_repository%-web}" ]] || {
    echo "API and web images must belong to the same repository" >&2
    return 1
  }
}

if [[ "${1:-}" == "--validate-images" ]]; then
  [[ "$#" -eq 3 ]] || { echo "Usage: $0 --validate-images API_IMAGE WEB_IMAGE" >&2; exit 2; }
  validate_images "$2" "$3"
  echo "Image references are valid and use one commit SHA."
  exit 0
fi

api_image="${1:?Pass the immutable API image reference}"
web_image="${2:?Pass the immutable web image reference}"
validate_images "$api_image" "$web_image"

: "${DEPLOY_ENV_FILE:=/opt/online-exam/server.env}"
: "${DEPLOY_TLS_DIR:=/opt/online-exam/tls}"

[[ -f "$DEPLOY_ENV_FILE" ]] || { echo "Missing server environment file: $DEPLOY_ENV_FILE" >&2; exit 1; }
[[ -f "$DEPLOY_TLS_DIR/fullchain.pem" && -f "$DEPLOY_TLS_DIR/privkey.pem" ]] || {
  echo "TLS directory must contain fullchain.pem and privkey.pem: $DEPLOY_TLS_DIR" >&2
  exit 1
}

exec 9>/tmp/online-exam-staging.lock
flock -n 9 || { echo "Another staging deployment is running" >&2; exit 1; }

# Pull both images before changing the running deployment.
docker pull "$api_image"
docker pull "$web_image"

# Validate the proxy configuration and mounted TLS pair before migrations or downtime.
docker run --rm --network bridge --add-host api:host-gateway \
  --volume "$DEPLOY_TLS_DIR:/etc/nginx/tls:ro" \
  --entrypoint nginx "$web_image" -t

# Run schema/index preparation before replacing containers. Rollback never reverses migrations.
docker run --rm --network host --env-file "$DEPLOY_ENV_FILE" "$api_image" node scripts/prepare-concurrency-indexes.cjs
docker run --rm --network host --env-file "$DEPLOY_ENV_FILE" "$api_image" npx --no-install prisma migrate deploy

has_api=false
has_web=false
has_legacy_api=false
docker container inspect "$api_container" >/dev/null 2>&1 && has_api=true
docker container inspect "$web_container" >/dev/null 2>&1 && has_web=true
docker container inspect "$legacy_api_container" >/dev/null 2>&1 && has_legacy_api=true

if [[ "$has_legacy_api" == "true" && ( "$has_api" == "true" || "$has_web" == "true" ) ]]; then
  echo "Both legacy and split staging containers exist; inspect them before deployment." >&2
  exit 1
fi
if [[ "$has_legacy_api" != "true" && "$has_api" != "$has_web" ]]; then
  echo "Staging has only one of the split API/web containers; refusing an unsafe partial replacement." >&2
  exit 1
fi

previous_api_name=""
previous_web_name=""
if [[ "$has_legacy_api" == "true" ]]; then
  # Preserve the old single-container staging deployment during the first split rollout.
  previous_api_name="$legacy_api_container"
elif [[ "$has_api" == "true" ]]; then
  previous_api_name="$api_container"
  previous_web_name="$web_container"
fi

suffix="$(date -u +%Y%m%dT%H%M%SZ)-$$"
backup_api="${api_container}-rollback-${suffix}"
backup_web="${web_container}-rollback-${suffix}"
api_old_stopped=false
web_old_stopped=false
api_backup_created=false
web_backup_created=false
new_api_started=false
new_web_started=false

rollback_on_error() {
  local status=$?
  trap - ERR
  set +e

  if [[ "$new_web_started" == "true" ]]; then
    docker rm -f "$web_container" >/dev/null 2>&1
  fi
  if [[ "$new_api_started" == "true" ]]; then
    docker rm -f "$api_container" >/dev/null 2>&1
  fi

  if [[ "$api_backup_created" == "true" ]]; then
    docker rename "$backup_api" "$previous_api_name" &&
      docker start "$previous_api_name" >/dev/null
  elif [[ "$api_old_stopped" == "true" ]]; then
    docker start "$previous_api_name" >/dev/null
  fi

  if [[ "$web_backup_created" == "true" ]]; then
    docker rename "$backup_web" "$previous_web_name" &&
      docker start "$previous_web_name" >/dev/null
  elif [[ "$web_old_stopped" == "true" ]]; then
    docker start "$previous_web_name" >/dev/null
  fi

  echo "Staging deployment failed; the previous application containers were restored where available. Database migrations were not reversed." >&2
  exit "$status"
}
trap rollback_on_error ERR

# Stop the old web entry point before the old API to minimize inconsistent routing.
if [[ -n "$previous_web_name" ]]; then
  docker stop --time 20 "$previous_web_name" >/dev/null
  web_old_stopped=true
  docker rename "$previous_web_name" "$backup_web"
  web_backup_created=true
fi
if [[ -n "$previous_api_name" ]]; then
  docker stop --time 20 "$previous_api_name" >/dev/null
  api_old_stopped=true
  docker rename "$previous_api_name" "$backup_api"
  api_backup_created=true
fi

# Keep the existing host-network API setup so server.env can continue using host-local services.
new_api_started=true
docker run -d --name "$api_container" --restart unless-stopped --network host \
  --env-file "$DEPLOY_ENV_FILE" "$api_image" >/dev/null
wait_healthy() {
  local name="$1"
  local health state
  for _ in $(seq 1 36); do
    health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$name" 2>/dev/null || true)"
    state="$(docker inspect --format '{{.State.Status}}' "$name" 2>/dev/null || true)"
    if [[ "$state" != "running" ]]; then
      docker logs --tail 80 "$name" >&2 || true
      echo "Container did not remain running: $name" >&2
      return 1
    fi
    if [[ "$health" == "healthy" ]]; then
      return 0
    fi
    if [[ "$health" == "unhealthy" ]]; then
      docker logs --tail 80 "$name" >&2 || true
      echo "Container health check failed: $name" >&2
      return 1
    fi
    sleep 5
  done
  docker logs --tail 80 "$name" >&2 || true
  echo "Timed out waiting for a healthy container: $name" >&2
  return 1
}

wait_healthy "$api_container"

# The web container is bridged to the host API via Docker's host-gateway alias.
# Only the reverse proxy publishes public ports; the host firewall must block external access to TCP/4000.
new_web_started=true
docker run -d --name "$web_container" --restart unless-stopped \
  --read-only --tmpfs /tmp:uid=101,gid=101,mode=1770,size=64m \
  --cap-drop ALL --security-opt no-new-privileges \
  --memory 256m --pids-limit 128 --ulimit nofile=16384:16384 \
  --network bridge --add-host api:host-gateway \
  --publish 80:8080 --publish 443:8443 \
  --volume "$DEPLOY_TLS_DIR:/etc/nginx/tls:ro" \
  "$web_image" >/dev/null
wait_healthy "$web_container"

trap - ERR

# Keep the immediately previous matching pair for manual rollback. Prune older pairs only
# after the new API and web containers have both passed their Docker health checks.
if [[ "$api_backup_created" == "true" && "$web_backup_created" == "true" ]]; then
  while IFS= read -r old; do
    [[ -z "$old" || "$old" == "$backup_api" ]] || docker rm "$old" >/dev/null 2>&1 || true
  done < <(docker ps -a --filter "name=${api_container}-rollback-" --format '{{.Names}}')
  while IFS= read -r old; do
    [[ -z "$old" || "$old" == "$backup_web" ]] || docker rm "$old" >/dev/null
  done < <(docker ps -a --filter "name=${web_container}-rollback-" --format '{{.Names}}')
fi

echo "Healthy staging deployment:"
echo "  API: $api_image"
echo "  Web: $web_image"
if [[ "$api_backup_created" == "true" ]]; then
  echo "Rollback API container: $backup_api"
fi
if [[ "$web_backup_created" == "true" ]]; then
  echo "Rollback web container: $backup_web"
fi
if [[ "$api_backup_created" != "true" ]]; then
  echo "No previous staging API container was present."
fi
