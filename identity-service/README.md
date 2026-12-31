# Taskify - Identity Service

Authentication, user profiles and admin user management for the Taskify microservices project.
Owns the `users`, `refresh_tokens`, `admin_audit_log` and `system_settings` tables. Other services never touch this database; they use the `/internal` API.

**Stack:** Node.js 20+ (ESM), Express 4, PostgreSQL 14+, JWT (HS256), bcrypt, zod.

## Quick start

### Option A: Docker (easiest)
```bash
docker compose up --build
```
Service: http://localhost:4001, admin: `admin@example.com` / `Admin12345` (change it in production).

### Option B: local
```bash
cp .env.example .env        # edit values (DATABASE_URL must point to a database you created)
# start a PostgreSQL database matching DATABASE_URL, then:
npm install
npm run dev                 # runs migrations and seeds the admin automatically
npm test
```

## API

Errors always look like `{ "error": { "code": "...", "message": "...", "details": [...] } }`.

### Auth (public)
| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/auth/register` | `name, email, password` | 201 `{ user, tokens }`. Always creates a MEMBER |
| POST | `/auth/login` | `email, password` | `{ user, tokens }`. Deactivated accounts get 403 |
| POST | `/auth/refresh` | `refreshToken` | Rotates the refresh token (single use) |
| POST | `/auth/logout` | `refreshToken` | 204 |

`tokens` = `{ accessToken, refreshToken, tokenType, expiresIn }`. Send `Authorization: Bearer <accessToken>`.

With `allowRegistration` off, `/auth/register` answers 403 `REGISTRATION_CLOSED`; admins can still create accounts.

### System settings (public, read-only)
`GET /settings` returns `{ systemName, allowRegistration, maxSprintDays }`. The login page needs it before sign-in, so nothing secret belongs there.

### Current user (needs access token)
| Method | Path | Notes |
|---|---|---|
| GET | `/users/me` | Own profile |
| PATCH | `/users/me` | `{ name }` |
| PUT | `/users/me/password` | `{ currentPassword, newPassword }`, logs out other sessions, returns new tokens |
| POST | `/users/me/avatar` | multipart field `avatar` (JPEG/PNG/WebP, max 2MB) |
| DELETE | `/users/me/avatar` | |

### Admin (ADMIN role)
| Method | Path | Notes |
|---|---|---|
| GET | `/admin/users?page&pageSize&search&role&status` | Paginated (max 100/page) |
| POST | `/admin/users` | `{ name, email, password, role? }` |
| PATCH | `/admin/users/:id/role` | `{ role: "ADMIN" \| "MEMBER" }` |
| PATCH | `/admin/users/:id/status` | `{ isActive }`. Deactivating revokes all sessions |
| POST | `/admin/users/:id/reset-password` | `{ newPassword }`, 204 |
| DELETE | `/admin/users/:id` | 204 |
| GET, PATCH | `/admin/settings` | System settings: `{ systemName?, allowRegistration?, maxSprintDays? }` (2-40 characters, boolean, 1-90). Each change is in the audit log |
| GET | `/admin/audit-log?page&pageSize&action&actorId` | Who did what to whom: `USER_CREATED`, `ROLE_CHANGED`, `USER_DEACTIVATED`, `USER_ACTIVATED`, `PASSWORD_RESET`, `USER_DELETED`, `SETTINGS_UPDATED`. Newest first |

An admin cannot change the role/status of, or delete, their own account, so the last admin can never be removed.
Every admin action and its audit entry are saved in one transaction. `/admin/*` checks the database (not the token) for the caller's current role and active status, so a demoted or deactivated admin loses access immediately.

### Internal (service-to-service, header `X-Internal-API-Key`)
| Method | Path | Used by |
|---|---|---|
| GET | `/internal/users/lookup?email=` | Project Service, "add member by exact email". One user or 404, never a list. Returns `isActive` so the caller can reject deactivated users |
| GET | `/internal/users?ids=a,b,c` | Any service, resolve ids to name/avatar (max 100) |

Do **not** expose `/internal` through the API Gateway. The Project Service must verify that the caller is a Manager/Admin before using the lookup.

`GET /internal/settings` returns the system settings; the Issue Service reads `maxSprintDays` from it.

### Other
`GET /health` - liveness + DB check. `GET /uploads/avatars/<file>` - avatar images.

## Integration with other services

- **API Gateway:** verify the JWT with the same `JWT_ACCESS_SECRET` and `JWT_ISSUER` (HS256). Claims: `sub` = user id, `role` = `ADMIN`/`MEMBER`. Project roles are intentionally **not** in the token.
- **Events** (`src/events/publisher.js`): `user.deactivated` and `user.deleted` are emitted. They go through the outbox to RabbitMQ, or straight to the other services when `RABBITMQ_URL` is empty. Project removes the memberships of a deleted user, Issue unassigns their open issues.

## Security decisions
- Passwords hashed with bcrypt (cost 12), length 8-72, must include a letter and a number.
- Login does not reveal whether an email exists (same error, constant-time dummy compare).
- Access tokens last 15 min. Refresh tokens are random, stored only as SHA-256 hashes, rotated on every use; reusing an old one revokes all of that user's sessions. For 20 seconds after a refresh the old one is still accepted (two tabs refreshing together), unless the user signed out or changed the password in between.
- Rate limits on login (failed attempts), register, refresh; helmet headers; 10kb JSON body limit.
- Avatar upload: random server-side file name, size limit, mimetype and file-signature check.
- Registration can't set a role (unknown fields are dropped).
- Known limit: a deactivated user's already-issued access token works on non-admin routes until it expires (max 15 min); their refresh tokens are revoked immediately. Admin routes are not affected (see above).
- Expired refresh tokens are purged automatically (hourly job).

## Project structure
```
src/
  app.js, server.js, config.js, logger.js
  db/          pool, migrate, migrations/*.sql, seedAdmin
  middleware/  auth, validate, rateLimit, upload, errorHandler
  routes/      auth, users, admin, internal
  services/    authService, userService, adminService
  validation/  zod schemas
  events/      publisher (outbox), broker (RabbitMQ), http (without RabbitMQ)
tests/         unit tests (node:test)
```

## Possible next steps
RS256 + JWKS instead of a shared secret, email verification and password reset by email, an OpenAPI/Swagger page, integration tests with a test database.

## Admin numbers

`GET /admin/stats` (admin only): users total / active / deactivated / admins, sign-ups in the last 7 days, and sign-ups per day for the last 14 days. The admin dashboard also reads `GET /admin/stats/projects` (Project Service) and `GET /admin/stats/issues` (Issue Service); the gateway routes those two paths to their services, for global admins only, and each service checks the role again.
