import { Router } from 'express';
import { config } from '../config.js';

const router = Router();

// Is the gateway itself alive?
router.get('/health', (req, res) => res.json({ status: 'ok', service: 'api-gateway' }));

// Are the services behind it alive? (200 even when some are down: read the body.)
router.get('/health/services', async (req, res) => {
  const entries = await Promise.all(
    Object.entries(config.services).map(async ([name, { url }]) => {
      const started = Date.now();
      try {
        const r = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) });
        return [name, { status: r.ok ? 'up' : 'down', httpStatus: r.status, ms: Date.now() - started }];
      } catch {
        return [name, { status: 'down', ms: Date.now() - started }];
      }
    }),
  );
  const services = Object.fromEntries(entries);
  const allUp = entries.every(([, s]) => s.status === 'up');
  res.json({ status: allUp ? 'ok' : 'degraded', services });
});

export default router;
