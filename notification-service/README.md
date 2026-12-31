# Taskify - Notification Service

In-app notifications. Owns the `notifications` and `processed_events` tables in its **own database** (`notification_db`).
It has no HTTP dependency on other services: notifications are built from events received through RabbitMQ.

**Stack:** Node.js 20+ (ESM), Express 4, PostgreSQL 14+, zod, amqplib. No CORS (the gateway owns it).

## Quick start
```bash
cp .env.example .env     # DATABASE_URL -> your notification_db; same JWT_ACCESS_SECRET and INTERNAL_API_KEY as the others
# create the database once:  CREATE DATABASE notification_db;
npm install
npm run dev              # migrations run automatically, listens on :4004
npm test
```
`RABBITMQ_URL` must have the same value in every service, or be empty in every one; then the services call `POST /internal/events` here directly.
Clients reach it only through the gateway: `http://localhost:4000/api/notifications`.

## What creates a notification
| Event | Recipient | Message |
|---|---|---|
| `member.added` | the new member | You were added to the project "X" as Developer |
| `issue.assigned` | the assignee | WEB-1 was assigned to you |
| `issue.due_tomorrow` | the assignee | WEB-1 is due tomorrow (2026-12-31) |
| `issue.overdue` | the assignee | WEB-1 is overdue (it was due on 2026-12-31) |
| `issue.status_changed` | the issue's reporter and assignee, except whoever made the change | WEB-1 moved from To Do to In Progress |

Never to the person who did the action. Comments are described below; sprint extensions send no notification, and nothing is sent by email.
Also handled: `project.deleted` and `user.deleted` remove the related notifications.

## API (clients prefix `/api`). All need a Bearer token and only ever touch the caller's own notifications
| Method | Path | Notes |
|---|---|---|
| GET | `/notifications` | `?unread=true&page=1&pageSize=20` (max 50). Returns `data`, `unreadCount`, `pagination`. Newest first |
| GET | `/notifications/unread-count` | `{ unreadCount }` for the bell |
| PATCH | `/notifications/:id/read` | Idempotent. Someone else's id gives 404 |
| POST | `/notifications/read-all` | `{ updated, unreadCount: 0 }` |
| DELETE | `/notifications/:id` | 204 |

Each item: `{ id, type, message, projectId, data, isRead, readAt, createdAt }`. `data` holds ids (`issueKey`, `projectId`, ...) so the UI can link to the issue.
Internal (service key only, never through the gateway): `GET /internal/stats`, `POST /internal/events` `{ id?, event, payload }`.

## Notes
- Delivery is at least once; the event id is stored with the notifications in one transaction, so a repeat creates nothing.
- A failing message is retried once, then goes to the queue `notification-service.events.dead`.
- Notifications older than `RETENTION_DAYS` (default 90) are deleted hourly.

## Comment notifications

`comment.created` and `comment.mention_added` produce `COMMENT_MENTION` (mentioned people) and `COMMENT_ADDED` (the issue's reporter and assignee, unless they wrote the comment or were already mentioned). Nobody is notified about their own comment. Migration `002_comment_types.sql` widens the `type` check.
