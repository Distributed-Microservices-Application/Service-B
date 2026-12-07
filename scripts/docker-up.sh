#!/usr/bin/env bash
# Run the service and PostgreSQL using nothing but the Docker CLI.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

NETWORK="${NETWORK:-service-b-net}"
DB_CONTAINER="${DB_CONTAINER:-service-b-db}"
APP_CONTAINER="${APP_CONTAINER:-service-b-app}"
DB_VOLUME="${DB_VOLUME:-service-b-pgdata}"
IMAGE="${IMAGE:-service-b:latest}"
PORT="${PORT:-3000}"
DB_NAME="${DB_NAME:-sums}"
DB_USER="${DB_USER:-postgres}"
DB_PASSWORD="${DB_PASSWORD:-postgres}"

echo "building $IMAGE"
docker build -t "$IMAGE" "$ROOT_DIR"

docker network inspect "$NETWORK" >/dev/null 2>&1 ||
  docker network create "$NETWORK" >/dev/null
docker volume inspect "$DB_VOLUME" >/dev/null 2>&1 ||
  docker volume create "$DB_VOLUME" >/dev/null

# Replace stale containers from an earlier run; the volume keeps the total.
docker rm -f "$APP_CONTAINER" >/dev/null 2>&1 || true
docker rm -f "$DB_CONTAINER" >/dev/null 2>&1 || true

echo "starting PostgreSQL"
docker run -d \
  --name "$DB_CONTAINER" \
  --network "$NETWORK" \
  -e POSTGRES_USER="$DB_USER" \
  -e POSTGRES_PASSWORD="$DB_PASSWORD" \
  -e POSTGRES_DB="$DB_NAME" \
  -v "$DB_VOLUME:/var/lib/postgresql/data" \
  -v "$ROOT_DIR/sql/schema.sql:/docker-entrypoint-initdb.d/001-schema.sql:ro" \
  postgres:17-alpine >/dev/null

echo "waiting for PostgreSQL to accept connections"
for attempt in $(seq 1 60); do
  if docker exec "$DB_CONTAINER" pg_isready -U "$DB_USER" -d "$DB_NAME" >/dev/null 2>&1; then
    break
  fi
  if [ "$attempt" -eq 60 ]; then
    echo "PostgreSQL did not become ready; see: docker logs $DB_CONTAINER" >&2
    exit 1
  fi
  sleep 1
done

echo "starting service-b"
docker run -d \
  --name "$APP_CONTAINER" \
  --network "$NETWORK" \
  -p "$PORT:3000" \
  -e DATABASE_URL="postgres://$DB_USER:$DB_PASSWORD@$DB_CONTAINER:5432/$DB_NAME" \
  --restart unless-stopped \
  "$IMAGE" >/dev/null

echo "service-b is running on http://localhost:$PORT"
echo "logs:  docker logs -f $APP_CONTAINER"
echo "stop:  ./scripts/docker-down.sh"
