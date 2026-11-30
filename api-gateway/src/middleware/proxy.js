import { createProxyMiddleware } from 'http-proxy-middleware';
import { config } from '../config.js';
import { logger } from '../logger.js';

const NETWORK_ERRORS = {
  ECONNREFUSED: [503, 'SERVICE_UNAVAILABLE', 'The service is not reachable right now'],
  ENOTFOUND: [503, 'SERVICE_UNAVAILABLE', 'The service is not reachable right now'],
  EAI_AGAIN: [503, 'SERVICE_UNAVAILABLE', 'The service is not reachable right now'],
  ETIMEDOUT: [504, 'GATEWAY_TIMEOUT', 'The service took too long to respond'],
  ECONNRESET: [502, 'BAD_GATEWAY', 'The service closed the connection unexpectedly'],
};

function onProxyError(err, req, res) {
  const netCode = err.code || err.errors?.[0]?.code; // Node 20 wraps dual-stack failures
  const [status, code, message] = NETWORK_ERRORS[netCode] ?? [502, 'BAD_GATEWAY', 'Bad response from the service'];
  logger.error('proxy error', { requestId: req.id, service: req.gateway?.service, netCode, error: err.message });

  if (typeof res.writeHead !== 'function' || res.headersSent) {
    res.destroy?.();
    return;
  }
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: { code, message } }));
}

// The gateway owns CORS. If a service also sends Access-Control-* headers the browser
// sees duplicates and blocks the response, so they are removed here.
function onProxyRes(proxyRes) {
  for (const h of Object.keys(proxyRes.headers)) {
    if (h.startsWith('access-control-')) delete proxyRes.headers[h];
  }
}

const common = {
  changeOrigin: true,
  xfwd: true,
  proxyTimeout: config.PROXY_TIMEOUT_MS,
  timeout: config.PROXY_TIMEOUT_MS,
  on: { error: onProxyError, proxyRes: onProxyRes },
};

// One dynamic proxy for /api/*: target and upstream path come from the routing table
// (set on req.gateway by resolveRoute). The request body is streamed, never parsed.
export const apiProxy = createProxyMiddleware({
  ...common,
  target: config.services.identity.url, // fallback only; `router` decides per request
  router: (req) => req.gateway.target,
  pathRewrite: (path, req) => req.gateway.upstreamPath,
});

// Public avatar images live in the Identity Service.
export const uploadsProxy = createProxyMiddleware({
  ...common,
  target: config.services.identity.url,
  pathRewrite: (path, req) => req.originalUrl,
});
