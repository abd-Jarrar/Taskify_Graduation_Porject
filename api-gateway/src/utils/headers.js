// Headers a client must never be able to set, because downstream services trust them.
const SPOOFABLE = ['x-user-id', 'x-user-role', 'x-internal-api-key', 'x-request-id'];

export function stripSpoofableHeaders(headers) {
  for (const h of SPOOFABLE) delete headers[h];
  return headers;
}

export function setIdentityHeaders(headers, user) {
  headers['x-user-id'] = user.id;
  headers['x-user-role'] = user.role;
  return headers;
}
