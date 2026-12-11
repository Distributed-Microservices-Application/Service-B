import express from 'express';

import { parseAmount, serializeTotal } from './amount.js';
import { metrics as defaultMetrics } from './metrics.js';

const INVALID_BODY_MESSAGE =
  'request body must be JSON like {"number": 42}, where number is a 64-bit integer';

function routeLabel(req) {
  // Use the matched route when available to avoid high-cardinality labels.
  if (req.route?.path) {
    const base = req.baseUrl || '';
    return `${base}${req.route.path}`;
  }
  return req.path || 'unknown';
}

/**
 * Build the Express application. The repository is injected so the app can be
 * tested without a database.
 *
 * Expects `repository.addToTotal(amount)`, `repository.getTotal()` and
 * `repository.ping()`.
 */
export function createApp(repository, { metrics = defaultMetrics } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));

  // Basic HTTP instrumentation for Prometheus.
  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const durationSeconds = Number(process.hrtime.bigint() - start) / 1e9;
      const labels = {
        method: req.method,
        path: routeLabel(req),
        status: String(res.statusCode),
      };
      metrics.httpRequestsTotal.inc(labels);
      metrics.httpRequestDurationSeconds.observe(labels, durationSeconds);
    });
    next();
  });

  app.get('/health', async (_req, res) => {
    try {
      await repository.ping();
      res.json({ status: 'ok' });
    } catch (error) {
      console.error('health check failed:', error.message);
      res.status(503).json({ status: 'unavailable' });
    }
  });

  app.get('/metrics', async (_req, res) => {
    try {
      // Keep the gauge fresh for scrapes.
      const total = await repository.getTotal();
      const numeric = Number(total);
      if (Number.isFinite(numeric)) {
        metrics.runningTotal.set(numeric);
      }
    } catch {
      // Metrics endpoint should still respond even if DB read fails.
    }
    res.set('content-type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(metrics.render());
  });

  app.get('/sum', async (_req, res) => {
    const total = await repository.getTotal();
    res.json({ total: serializeTotal(total) });
  });

  app.post('/add', async (req, res) => {
    const body = req.body;

    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: INVALID_BODY_MESSAGE });
    }

    const amount = parseAmount(body.number);

    if (amount === null) {
      return res.status(400).json({ error: INVALID_BODY_MESSAGE });
    }

    const total = await repository.addToTotal(amount);
    metrics.addOperationsTotal.inc({ source: 'http' });
    const numeric = Number(total);
    if (Number.isFinite(numeric)) {
      metrics.runningTotal.set(numeric);
    }

    return res.json({ total: serializeTotal(total) });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: 'not found' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((error, _req, res, _next) => {
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'request body is not valid JSON' });
    }

    if (error.type === 'entity.too.large') {
      return res.status(413).json({ error: 'request body is too large' });
    }

    console.error('unhandled request error:', error);
    return res.status(500).json({ error: 'internal server error' });
  });

  return app;
}
