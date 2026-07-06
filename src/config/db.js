const { Pool } = require('pg');
const env = require('./env');
const logger = require('../utils/logger');

// Single shared pool. The DB itself should be firewalled to only accept
// connections from this server (see deployment/SECURITY_CHECKLIST.md) —
// this app connects with a least-privilege role, never the superuser.
const pool = new Pool({
  connectionString: env.databaseUrl,
  ssl: env.pgSsl ? { rejectUnauthorized: true } : false,
  max: 10,
  idleTimeoutMillis: 30000,
});

pool.on('error', (err) => {
  // eslint-disable-next-line no-console
  console.error('Unexpected PostgreSQL pool error', err);
});

async function query(text, params) {
  const start = Date.now();
  const res = await pool.query(text, params);
  const duration = Date.now() - start;
  if (duration > 200) {
    // eslint-disable-next-line no-console
    console.warn(`Slow query (${duration}ms): ${text}`);
  }
  return res;
}

// Startup connectivity check: logs host/db (never credentials) so a bad
// DATABASE_URL is visible in the logs immediately, not on the first request.
async function checkConnection() {
  let target = 'database';
  try {
    const { host, pathname } = new URL(env.databaseUrl);
    target = `${host}${pathname}`;
  } catch {
    /* leave generic label if DATABASE_URL is unset/unparseable */
  }
  try {
    const res = await pool.query('SELECT version()');
    logger.info(`PostgreSQL connected: ${target} — ${res.rows[0].version.split(' on ')[0]}`);
    return true;
  } catch (err) {
    logger.error(`PostgreSQL connection FAILED: ${target} — ${err.message}`);
    return false;
  }
}

async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, withTransaction, checkConnection };
