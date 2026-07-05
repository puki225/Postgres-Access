# db-query-proxy

Small, read-only HTTPS proxy in front of the finance-dashboard Postgres
database. Exists purely so an assistant (or anything else without a raw TCP
path to Postgres) can inspect schema/data over plain HTTPS.

Every route except `/health` requires header `x-api-key: <API_KEY>` — unless
`API_KEY` is left unset, in which case all routes are open with no auth.

## Endpoints

- `GET /health` — liveness check, no auth.
- `GET /tables` — list tables in the `public` schema.
- `GET /schema/:table` — columns + indexes for a table.
- `POST /query` `{ "sql": "SELECT ..." }` — run a single read-only query.
  Only `SELECT`/`WITH` statements are accepted; anything containing a write
  keyword (`INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `TRUNCATE`, `GRANT`,
  `CREATE`, ...), a second statement, or a semicolon before the end is
  rejected before it reaches Postgres. Results are capped at 500 rows and
  queries are killed after 8s (`statement_timeout`).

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

## Hardening (recommended, not required)

The connection string above will typically be the same superuser/owner
credential the main app uses. For a bit more isolation, consider creating a
dedicated read-only Postgres role and pointing this service's `DATABASE_URL`
at it instead:

```sql
CREATE ROLE db_query_proxy_ro WITH LOGIN PASSWORD '<choose-a-password>';
GRANT CONNECT ON DATABASE railway TO db_query_proxy_ro;
GRANT USAGE ON SCHEMA public TO db_query_proxy_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO db_query_proxy_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO db_query_proxy_ro;
```

This is defense in depth on top of the app-level SELECT-only check above, not
a replacement for it.
