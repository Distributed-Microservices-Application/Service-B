import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool, createRepository, migrateWithRetry } from './db.js';

const config = loadConfig();
const pool = createPool(config.connectionString);
const repository = createRepository(pool);

async function start() {
  await migrateWithRetry(pool);

  const app = createApp(repository);
  const server = app.listen(config.port, () => {
    console.log(`service-b listening on http://localhost:${config.port}`);
  });

  let shuttingDown = false;

  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down`);

    server.close(async (serverError) => {
      try {
        await pool.end();
      } catch (poolError) {
        console.error('failed to close the database pool:', poolError);
      }

      if (serverError) {
        console.error('failed to close the HTTP server:', serverError);
        process.exit(1);
      }

      process.exit(0);
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch(async (error) => {
  console.error('failed to start service-b:', error);
  await pool.end().catch(() => {});
  process.exit(1);
});
