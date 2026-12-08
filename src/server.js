import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool, createRepository, migrateWithRetry } from './db.js';
import { createKafkaConsumer } from './kafka.js';

const config = loadConfig();
const pool = createPool(config.connectionString);
const repository = createRepository(pool);
const kafkaConsumer = createKafkaConsumer(config, repository);

async function start() {
  await migrateWithRetry(pool);

  const app = createApp(repository);
  const server = app.listen(config.port, () => {
    console.log(`service-b listening on http://localhost:${config.port}`);
  });

  // Start Kafka consumer in the background so HTTP stays available while Kafka
  // is still coming up.
  kafkaConsumer.start().catch((error) => {
    console.error('kafka consumer stopped unexpectedly:', error);
    process.exit(1);
  });

  let shuttingDown = false;

  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down`);

    server.close(async (serverError) => {
      let exitCode = serverError ? 1 : 0;

      try {
        await kafkaConsumer.stop();
      } catch (error) {
        console.error('failed to stop kafka consumer:', error);
        exitCode = 1;
      }

      try {
        await pool.end();
      } catch (poolError) {
        console.error('failed to close the database pool:', poolError);
        exitCode = 1;
      }

      if (serverError) {
        console.error('failed to close the HTTP server:', serverError);
      }

      process.exit(exitCode);
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch(async (error) => {
  console.error('failed to start service-b:', error);
  try {
    await kafkaConsumer.stop();
  } catch {
    // ignore
  }
  await pool.end().catch(() => {});
  process.exit(1);
});
