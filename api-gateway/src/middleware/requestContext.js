import crypto from 'node:crypto';
import { stripSpoofableHeaders } from '../utils/headers.js';

// Gives every request an id (forwarded to services and returned to the client)
// and removes any identity headers the client tried to send.
export function requestContext(req, res, next) {
  stripSpoofableHeaders(req.headers);
  req.id = crypto.randomUUID();
  req.headers['x-request-id'] = req.id;
  res.setHeader('X-Request-Id', req.id);
  next();
}
