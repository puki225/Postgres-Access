# db-query-proxy

Small HTTPS proxy in front of the finance-dashboard Postgres database.
Exists so an assistant (or anything else without a raw TCP path to Postgres)
can inspect and modify data over plain HTTPS.

Every route except `/health` requires header `x-api-key: <API_KEY>` — unless
`API_KEY` is left unset, in which case all routes are open with no auth.

**Warning:** `/query` accepts arbitrary SQL, including `DROP`/`TRUNCATE`/
`DELETE`/`ALTER`/`GRANT`, with no keyword restrictions. Combined with
`API_KEY` unset, this endpoint is fully open read-write (and schema-write)
access to the database for anyone who has the URL.

## Endpoints

- `GET /health` — liveness check, no auth.
- `GET /tables` — list tables in the `public` schema.
- `GET /schema/:table` — columns + indexes for a table.
- `POST /query` `{ "sql": "..." }` — run arbitrary SQL. Results are capped at
  500 rows and queries are killed after 8s (`statement_timeout`).

## Environment variables

- `DATABASE_URL` — Postgres connection string.
- `API_KEY` — optional shared secret required on every non-health request.
  If unset, the service has no auth and is fully open to anyone with the URL.
- `PORT` — defaults to 8080.

## Deploy (Railway)

1. Create a new Railway service from this repo.
2. Set `DATABASE_URL` to the target Postgres instance's connection string.
3. (Optional but recommended) Set `API_KEY` to a long random value
   (e.g. `openssl rand -hex 32`) to require auth on every request.
4. Deploy — Railway will run `npm start`.
