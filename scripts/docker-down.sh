#!/usr/bin/env bash
# Stop the containers created by scripts/docker-up.sh.
set -euo pipefail

DB_CONTAINER="${DB_CONTAINER:-service-b-db}"
APP_CONTAINER="${APP_CONTAINER:-service-b-app}"
NETWORK="${NETWORK:-service-b-net}"
DB_VOLUME="${DB_VOLUME:-service-b-pgdata}"

docker rm -f "$APP_CONTAINER" >/dev/null 2>&1 || true
docker rm -f "$DB_CONTAINER" >/dev/null 2>&1 || true
docker network rm "$NETWORK" >/dev/null 2>&1 || true

if [ "${1:-}" = "--volumes" ] || [ "${1:-}" = "-v" ]; then
  docker volume rm "$DB_VOLUME" >/dev/null 2>&1 || true
  echo "containers, network and data volume removed"
else
  echo "containers and network removed (data volume '$DB_VOLUME' kept)"
fi
