# Taskify

A simplified Jira built as microservices (graduation project).

```
Frontend :5173 (built) --> API Gateway :4000 --> Identity :4001   (built)
                                         |-> Project  :4002   (built)
                                         |-> Issue    :4003   (built)
                                         '-> Notification :4004   (built)

Events between services:  service --(outbox)--> RabbitMQ --> Issue Service, Notification Service
```

| Folder | What |
|---|---|
| `frontend/` | React web app (English and Arabic, right-to-left aware) |
| `api-gateway/` | Single entry point: JWT check, routing, rate limits |
| `identity-service/` | Accounts, sessions, admin user management, admin audit log |
| `project-service/` | Projects, members (add by exact email), issue types, workflows (custom statuses and allowed moves) |
| `issue-service/` | Issues, subtasks, automatic keys (PRJ-1), list filters, smart priority, calendar, due date reminders, workload and reports |
| `notification-service/` | In-app notifications (bell, unread count, mark as read), built from events |
| `db/init-databases.sql` | Creates one database per service |
| [`docs/erd.md`](docs/erd.md) | Database design: diagrams of all four databases |
| `scripts/smoke-test.mjs` | End-to-end check through the gateway |
| `docker-compose.yml` | Runs everything: PostgreSQL, RabbitMQ, the four services, the gateway and the web app |

The master design document (decisions, permissions, contracts, status) is kept separately; attach it to any new working session.

## Run with one command
With PostgreSQL running, the databases created and the `.env` files filled in (steps 1-7 of "Run without Docker"):
```bash
node start.mjs
```
It installs the packages the first time, starts everything and prints the address: http://localhost:5173. Needs Node.js 20.19+ or 22.12+.

## Run with Docker
```bash
cp .env.example .env      # set DB_PASSWORD, JWT_ACCESS_SECRET, INTERNAL_API_KEY, RABBITMQ_PASSWORD (letters and digits only)
docker compose up --build -d
node scripts/smoke-test.mjs   # optional check
```
Then open http://localhost:5173 (change the port with `WEB_PORT` in `.env`).
If you started an older version of this compose file before, reset the database volume once: `docker compose down -v`.

## Run without Docker (your own PostgreSQL)
1. Create the databases once: `psql -U postgres -f db/init-databases.sql`
   (or use any existing empty database; Identity only needs the one named in its `DATABASE_URL`).
2. `identity-service/.env`: set `DATABASE_URL`, `JWT_ACCESS_SECRET`, `INTERNAL_API_KEY`, and `PUBLIC_BASE_URL=http://localhost:4000`.
3. `api-gateway/.env`: set the **same** `JWT_ACCESS_SECRET`.
4. Create the Project Service database once (name it as in `project-service/.env`): `CREATE DATABASE project_db;`
   and copy `project-service/.env.example` to `project-service/.env` (same `JWT_ACCESS_SECRET` and `INTERNAL_API_KEY` as Identity, its own `DATABASE_URL`).
5. Create the Issue Service database once: `CREATE DATABASE issue_db;`
   and copy `issue-service/.env.example` to `issue-service/.env` (same `JWT_ACCESS_SECRET` and `INTERNAL_API_KEY`, its own `DATABASE_URL`).
6. Create the Notification Service database once: `CREATE DATABASE notification_db;`
   and copy `notification-service/.env.example` to `notification-service/.env` (same `JWT_ACCESS_SECRET` and `INTERNAL_API_KEY`, its own `DATABASE_URL`).
7. RabbitMQ (optional, recommended). It carries the events: notifications, unassigning a removed member's issues, cleaning up after a deleted project.
   Easiest with Docker, only the broker: `docker run -d --name mini-rabbit -p 5672:5672 -p 15672:15672 -e RABBITMQ_DEFAULT_USER=mini -e RABBITMQ_DEFAULT_PASS=minipass rabbitmq:3-management`
   then put `RABBITMQ_URL=amqp://mini:minipass@localhost:5672` in the `.env` of **all four services** (identity, project, issue, notification).
   Without `RABBITMQ_URL` in **any** of them everything still works: the services send their events to each other directly over HTTP.
   Set it everywhere or nowhere.
8. In five terminals: `cd identity-service && npm install && npm run dev`, then the same in `project-service`, `issue-service`, `notification-service`, then `api-gateway`.
9. `node scripts/smoke-test.mjs` (Node 20+). It logs in as the seeded admin, so use the `ADMIN_EMAIL` / `ADMIN_PASSWORD` from the Identity `.env` (pass them as environment variables if they differ from the defaults).

10. The web app: `cd frontend && npm install && npm run dev`, then open http://localhost:5173.

Unit tests: `npm test` inside each service and inside `frontend`.

## Events
Each service writes its events into its own `outbox` table in the same transaction as the data change; a background relay
sends them to RabbitMQ (exchange `mini-jira.events`, topic routing by event name). Delivery is at least once, so consumers
are idempotent; a message that fails twice goes to `<queue>.dead` (visible in the RabbitMQ UI at http://localhost:15672).

| Event | From | Consumed by |
|---|---|---|
| `member.added` | Project | Notification |
| `member.removed` | Project | Issue (unassigns the user's open issues in that project) |
| `project.deleted` | Project | Issue (deletes its issues), Notification (deletes its notifications) |
| `user.deactivated` | Identity | Issue (unassigns their open issues everywhere) |
| `user.deleted` | Identity | Project (removes them from every project), Issue (same as above), Notification (deletes their notifications) |
| `workflow.updated` | Project | Issue (moves issues of removed statuses, refreshes status categories) |
| `issue.assigned`, `issue.status_changed` | Issue | Notification |
| `issue.due_tomorrow`, `issue.overdue` | Issue (scheduled check) | Notification |

## Rules
- Never commit a `.env` file. Secrets live only there.
- Each service owns its database. No service reads another service's tables.
- All client traffic goes through the gateway (`/api/...`).
