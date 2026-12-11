import { Kafka } from 'kafkajs';

import { parseAmount } from './amount.js';
import { metrics as defaultMetrics } from './metrics.js';

const RETRY_DELAY_MS = 2_000;

/**
 * Create a Kafka consumer that reads sum events published by Service-A and
 * applies them to the repository.
 */
export function createKafkaConsumer(config, repository, logger = console, { metrics = defaultMetrics } = {}) {
  const kafka = new Kafka({
    clientId: config.kafkaClientId,
    brokers: config.kafkaBrokers,
    retry: {
      initialRetryTime: 300,
      retries: 10,
    },
  });

  const consumer = kafka.consumer({ groupId: config.kafkaGroupId });
  let running = false;

  async function start() {
    await consumer.connect();
    await consumer.subscribe({ topic: config.kafkaTopic, fromBeginning: false });
    running = true;

    await consumer.run({
      // Process one message at a time so repository updates stay predictable.
      eachMessage: async ({ topic, partition, message }) => {
        const raw = message.value?.toString('utf8') ?? '';
        let payload;

        try {
          payload = JSON.parse(raw);
        } catch (error) {
          logger.error('kafka message is not valid JSON, skipping', {
            topic,
            partition,
            offset: message.offset,
            raw,
            error: error.message,
          });
          metrics.kafkaMessagesTotal.inc({ result: 'invalid_json' });
          return;
        }

        const amount = parseAmount(payload?.number);
        if (amount === null) {
          logger.error('kafka message has invalid number, skipping', {
            topic,
            partition,
            offset: message.offset,
            payload,
          });
          metrics.kafkaMessagesTotal.inc({ result: 'invalid' });
          return;
        }

        const total = await repository.addToTotal(amount);
        metrics.kafkaMessagesTotal.inc({ result: 'applied' });
        metrics.addOperationsTotal.inc({ source: 'kafka' });
        const numeric = Number(total);
        if (Number.isFinite(numeric)) {
          metrics.runningTotal.set(numeric);
        }
        logger.log(
          `applied kafka sum amount=${amount} partition=${partition} offset=${message.offset} total=${total}`,
        );
      },
    });
  }

  async function startWithRetry() {
    for (;;) {
      try {
        await start();
        logger.log(
          `kafka consumer connected (topic=${config.kafkaTopic}, group=${config.kafkaGroupId}, brokers=${config.kafkaBrokers.join(',')})`,
        );
        return;
      } catch (error) {
        logger.error(`kafka consumer failed to start: ${error.message}`);
        try {
          await consumer.disconnect();
        } catch {
          // ignore disconnect errors during retry
        }
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      }
    }
  }

  async function stop() {
    if (!running) {
      // consumer may not be connected yet; best-effort disconnect.
      try {
        await consumer.disconnect();
      } catch {
        // ignore
      }
      return;
    }
    running = false;
    await consumer.disconnect();
  }

  return { start: startWithRetry, stop, consumer };
}
