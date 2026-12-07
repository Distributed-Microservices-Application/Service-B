# Service-B

Node.js + PostgreSQL service that adds a number to a running total.

## How to run the service

### 1. Start PostgreSQL (once)

```bash
docker network create service-b-net
docker volume create service-b-pgdata

docker run -d --name service-b-db --network service-b-net \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=sums \
  -v service-b-pgdata:/var/lib/postgresql/data \
  -v "$PWD/sql/schema.sql:/docker-entrypoint-initdb.d/001-schema.sql:ro" \
  postgres:17-alpine

until docker exec service-b-db pg_isready -U postgres -d sums; do sleep 1; done
```

### 2. Build and run the service

```bash
docker build -t service-b:latest .

docker run --rm -p 3000:3000 --name service-b-app --network service-b-net \
  -e DATABASE_URL=postgres://postgres:postgres@service-b-db:5432/sums \
  service-b:latest
```

The service is now at <http://localhost:3000>. Stop it with `Ctrl+C`; remove the
database with:

```bash
docker rm -f service-b-db
docker network rm service-b-net
docker volume rm service-b-pgdata   # also deletes the stored total
```

Shortcut: `./scripts/docker-up.sh` and `./scripts/docker-down.sh` run the same
steps for you.

## Ports

| Service        | Port                   |
| -------------- | ---------------------- |
| Service-B API  | `3000`                 |
| PostgreSQL     | `5432` (internal only) |

## API

| Method | Path      | Description                    |
| ------ | --------- | ------------------------------ |
| `POST` | `/add`    | Add `number` to the total      |
| `GET`  | `/sum`    | Return the current total       |
| `GET`  | `/health` | Check the database connection  |

```bash
curl -X POST localhost:3000/add \
  -H 'content-type: application/json' \
  -d '{"number": 5}'
# {"total":5}

curl localhost:3000/sum
# {"total":5}

curl localhost:3000/health
# {"status":"ok"}
```
