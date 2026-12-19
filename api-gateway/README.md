# Mini Jira - API Gateway

The single entry point of the system. The frontend talks only to the gateway (`http://localhost:4000/api/...`).
It verifies the JWT, applies rate limits, and forwards each request to the service that owns the path.

**Stack:** Node.js 20+ (ESM), Express 4, http-proxy-middleware 3, jsonwebtoken, express-rate-limit.
It has **no database**.

```
Frontend ──► API Gateway :4000 ──► Identity Service     :4001   (built)
                                ├► Project Service      :4002   (next)
                                ├► Issue Service        :4003
                                └► Notification Service :4004
```

## Quick start

### Local (Identity Service already running on :4001)
```bash
cp .env.example .env     # JWT_ACCESS_SECRET must equal the Identity Service's
npm install
npm run dev
npm test
```
Then set `PUBLIC_BASE_URL=http://localhost:4000` in the Identity Service `.env`, so avatar URLs go through the gateway.

### Everything with Docker
Put `docker-compose.yml` and `.env` in the parent folder (next to `identity-service/` and `api-gateway/`), then `docker compose up --build`.
Only port 4000 is exposed; the services are not reachable from outside.

## Routing table (`src/routes/table.js`)

Client calls `/api/<path>`; the service receives `/<path>`.

| Client path | Service | Access |
|---|---|---|
| `POST /api/auth/register`, `login`, `refresh`, `logout` | identity | public |
| `/api/users/**` | identity | any logged-in user |
| `GET /api/settings` | identity | public |
| `/api/admin/**` | identity | ADMIN only |
| `/api/projects/:id/issues/**` | issue | logged in |
| `/api/projects/**` (projects, members, issue types) | project | logged in |
| `/api/issues/**` | issue | logged in |
| `/api/notifications/**` | notification | logged in |
| `GET /uploads/avatars/<file>` | identity | public |
| `GET /health`, `GET /health/services` | gateway | public |

Anything else is 404. **`/internal/*` of the services is deliberately not routable** (e.g. the email lookup).
Adding a service later = one line in `RULES` + one URL in `.env`.

## What the gateway does

1. **Request id** on every request (`X-Request-Id`, forwarded to services, returned to the client).
2. **Strips spoofable headers** (`X-User-Id`, `X-User-Role`, `X-Internal-API-Key`) sent by clients.
3. **Path safety:** rejects `..`, `//`, encoded slashes, backslashes.
4. **JWT verification** (HS256, same secret/issuer as Identity) and the global-role check from the table.
5. **Rate limits:** per IP (300/min), public auth endpoints (30/min), per user (600/min), and member-adding
   `POST /api/projects/:id/members` (20/min per user), which protects the exact-email lookup.
6. **Forwards** the request (body streamed, multipart avatar upload works) with `Authorization` untouched plus
   `X-User-Id`, `X-User-Role`, `X-Request-Id`.
7. **CORS owned by the gateway:** service `Access-Control-*` headers are removed to avoid duplicate-header browser errors.
8. **Uniform errors:** `{ "error": { "code", "message" } }`; service down = 503 `SERVICE_UNAVAILABLE`, timeout = 504, other = 502.

## Contract for the next services (Project, Issue, Notification)

- Listen on their port and expose `GET /health`.
- Use the paths from the table without the `/api` prefix (e.g. Project Service serves `/projects`, `/projects/:id/members`).
- Identify the caller from `X-User-Id` / `X-User-Role`, **and** verify the forwarded JWT with the shared secret (defence in depth).
- The **project role** is never in the token. Project Service owns it; Issue Service asks Project Service.
- Don't send CORS headers (gateway does).
- Call Identity through `/internal/*` with `X-Internal-API-Key` (service-to-service, never via the gateway).

## Known limits
- An access token stays valid for its lifetime (15 min) after a user is deactivated; the gateway does not call Identity per request (by design, for speed).
- HS256 shared secret; RS256 + JWKS would be the production upgrade.
- Rate-limit counters are in memory (fine for one gateway instance; use Redis to scale out).

## Quick test (curl)
```bash
curl http://localhost:4000/health/services
curl -X POST http://localhost:4000/api/auth/login -H "Content-Type: application/json" \
     -d '{"email":"admin@example.com","password":"Admin12345"}'
curl http://localhost:4000/api/users/me -H "Authorization: Bearer <accessToken>"
curl http://localhost:4000/api/internal/users          # 404: not routable
```
