import { readFile } from 'node:fs/promises';

import pg from 'pg';

const { Pool } = pg;

const schemaUrl = new URL('../sql/schema.sql', import.meta.url);

/**
 * Create a PostgreSQL connection pool.
 *
 * Either pass a connection string (`postgres://user:pass@host:5432/db`) or a
 * regular node-postgres config object. Pool sizing can be tuned through the
 * usual PG* environment variables.
 */
export function createPool(connectionString) {
  const connection = connectionString
    ? { connectionString }
    : {}; // node-postgres reads PGHOST, PGUSER, ... from the environment.

  return new Pool({
    ...connection,
    max: Number(process.env.DB_POOL_MAX ?? 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
}

/** Create the `running_total` table and seed its single row if needed. */
export async function ensureSchema(pool) {
  const sql = await readFile(schemaUrl, 'utf8');
  await pool.query(sql);
}

/**
 * Wait for PostgreSQL to accept connections, then create the schema.
 * Useful when the service and the database start at the same time.
 */
export async function migrateWithRetry(pool, { attempts = 10, delayMs = 1_000 } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await ensureSchema(pool);
      return;
    } catch (error) {
      if (attempt >= attempts) throw error;
      console.warn(
        `database not ready (attempt ${attempt}/${attempts}): ${error.message}`,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

/**
 * Data access for the running total.
 *
 * `addToTotal` performs the read-modify-write in a single atomic statement, so
 * concurrent requests cannot lose updates.
 */
export function createRepository(pool) {
  return {
    async addToTotal(amount) {
      const { rows } = await pool.query(
        `INSERT INTO running_total (id, total)
         VALUES (1, $1::bigint)
         ON CONFLICT (id) DO UPDATE
            SET total = running_total.total + EXCLUDED.total,
                updated_at = now()
         RETURNING total`,
        [amount],
      );

      return rows[0].total;
    },

    async getTotal() {
      const { rows } = await pool.query(
        'SELECT total FROM running_total WHERE id = 1',
      );
      return rows.length > 0 ? rows[0].total : '0';
    },

    async ping() {
      await pool.query('SELECT 1');
    },
  };
}
