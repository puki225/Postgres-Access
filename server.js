require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 8080;
const API_KEY = process.env.API_KEY;
const MAX_ROWS = 500;
const STATEMENT_TIMEOUT_MS = 8000;

if (!API_KEY) {
  console.error('Missing required env var API_KEY');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  statement_timeout: STATEMENT_TIMEOUT_MS,
});

app.get('/health', (req, res) => res.json({ ok: true }));

app.use((req, res, next) => {
  if (req.get('x-api-key') !== API_KEY) return res.status(401).json({ error: 'Unauthorized' });
  next();
});

app.get('/tables', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' ORDER BY table_name`
    );
    res.json({ tables: rows.map(r => r.table_name) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/schema/:table', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT column_name, data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1
       ORDER BY ordinal_position`,
      [req.params.table]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Table not found' });

    const { rows: indexRows } = await pool.query(
      `SELECT indexname, indexdef FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = $1`,
      [req.params.table]
    );
    res.json({ columns: rows, indexes: indexRows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Only single-statement SELECT/WITH reads are allowed; everything else is rejected
// before it reaches Postgres (this endpoint is a diagnostic tool, not a write path).
function assertReadOnly(sql) {
  const trimmed = sql.trim().replace(/;\s*$/, '');
  if (!/^(select|with)\b/i.test(trimmed)) {
    throw new Error('Only SELECT/WITH statements are allowed');
  }
  if (trimmed.includes(';')) {
    throw new Error('Multiple statements are not allowed');
  }
  const forbidden = /\b(insert|update|delete|drop|alter|truncate|grant|revoke|create|copy|call|do|execute|vacuum|reindex|refresh|comment|lock|merge)\b/i;
  if (forbidden.test(trimmed)) {
    throw new Error('Query contains a disallowed keyword');
  }
  return trimmed;
}

app.post('/query', async (req, res) => {
  const { sql } = req.body || {};
  if (typeof sql !== 'string' || !sql.trim()) {
    return res.status(400).json({ error: 'Missing "sql" string in request body' });
  }
  try {
    const safeSql = assertReadOnly(sql);
    const result = await pool.query(safeSql);
    const truncated = result.rows.length > MAX_ROWS;
    res.json({
      rowCount: result.rowCount,
      truncated,
      rows: truncated ? result.rows.slice(0, MAX_ROWS) : result.rows,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`db-query-proxy listening on port ${PORT}`));
