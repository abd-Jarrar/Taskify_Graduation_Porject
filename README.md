# Mini Jira

A simplified Jira built as microservices (graduation project).

```
Frontend (planned) --> API Gateway :4000 --> Identity :4001   (built)
                                         |-> Project  :4002   (built)
                                         |-> Issue    :4003   (next)
                                         '-> Notification :4004
```

| Folder | What |
|---|---|
| `api-gateway/` | Single entry point: JWT check, routing, rate limits |
| `identity-service/` | Accounts, sessions, admin user management, admin audit log |
| `project-service/` | Projects, members (add by exact email), issue types |
| `db/init-databases.sql` | Creates one database per service |
| `scripts/smoke-test.mjs` | End-to-end check through the gateway |
| `docker-compose.yml` | Runs PostgreSQL + Identity + Project + Gateway |

The master design document (decisions, permissions, contracts, status) is kept separately; attach it to any new working session.

## Run with Docker
```bash
cp .env.example .env      # set DB_PASSWORD, JWT_ACCESS_SECRET, INTERNAL_API_KEY
docker compose up --build
node scripts/smoke-test.mjs
```
If you started an older version of this compose file before, reset the database volume once: `docker compose down -v`.

## Run without Docker (your own PostgreSQL)
1. Create the databases once: `psql -U postgres -f db/init-databases.sql`
   (or use any existing empty database; Identity only needs the one named in its `DATABASE_URL`).
2. `identity-service/.env`: set `DATABASE_URL`, `JWT_ACCESS_SECRET`, `INTERNAL_API_KEY`, and `PUBLIC_BASE_URL=http://localhost:4000`.
3. `api-gateway/.env`: set the **same** `JWT_ACCESS_SECRET`.
4. Create the Project Service database once (name it as in `project-service/.env`): `CREATE DATABASE project_db;`
   and copy `project-service/.env.example` to `project-service/.env` (same `JWT_ACCESS_SECRET` and `INTERNAL_API_KEY` as Identity, its own `DATABASE_URL`).
5. In three terminals: `cd identity-service && npm install && npm run dev`, then `cd project-service && npm install && npm run dev`, then `cd api-gateway && npm install && npm run dev`.
6. `node scripts/smoke-test.mjs` (Node 20+). It logs in as the seeded admin, so use the `ADMIN_EMAIL` / `ADMIN_PASSWORD` from the Identity `.env` (pass them as environment variables if they differ from the defaults).

Unit tests: `npm test` inside each service.

## Rules
- Never commit a `.env` file. Secrets live only there.
- Each service owns its database. No service reads another service's tables.
- All client traffic goes through the gateway (`/api/...`).
