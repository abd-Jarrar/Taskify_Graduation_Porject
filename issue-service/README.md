# Taskify - Issue Service

Issues and subtasks, with automatic keys (PRJ-1, PRJ-2, ...). Owns the `issues` and `issue_counters` tables in its
**own database** (`issue_db`). It never reads another service's data: membership, roles and issue types come from
the Project Service's `/internal` API, names and avatars from the Identity Service's.

**Stack:** Node.js 20+ (ESM), Express 4, PostgreSQL 14+, zod. No CORS (the gateway owns it).

## Quick start
```bash
cp .env.example .env     # DATABASE_URL -> your issue_db; same JWT_ACCESS_SECRET and INTERNAL_API_KEY as the other services
# create the database once:  CREATE DATABASE issue_db;
npm install
npm run dev              # migrations run automatically, listens on :4003
npm test
```
Identity and Project must be running. Set `RABBITMQ_URL` (same value in every service) so this service receives `member.removed`, `project.deleted`, `user.deactivated` and `user.deleted`. Clients reach this service only through the gateway:
`http://localhost:4000/api/projects/:projectId/issues` and `http://localhost:4000/api/issues/:key`.

## API (paths as the service sees them; clients prefix `/api`)
All need `Authorization: Bearer <accessToken>`. Errors: `{ "error": { "code", "message", "details"? } }`.
Anyone who may not see a project or issue gets **404**, never 403.

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/projects/:projectId/issues` | Manager, Developer | `{ title, description?, typeId?, priority?, status?, assigneeId? }`. Defaults: type Task, priority Medium, the workflow's start status, unassigned. Only a Manager may start an issue in another status. Only a Manager may set `assigneeId`. The reporter is the caller |
| GET | `/projects/:projectId/issues` | member or admin | Paginated list (see filters) |
| GET | `/issues/mine?projectId` | any signed-in user | "My tasks": the caller's open issues and subtasks in all their projects, most urgent first (see below) |
| GET | `/issues/:key` | member or admin | Details: fields, `subtasks`, `progress { total, done }`, `parent`, and `permissions` for the caller (what the UI may enable) |
| PATCH | `/issues/:key` | Manager | `{ title?, description?, priority?, typeId?, assigneeId? }`. `assigneeId: null` unassigns. A subtask's type is fixed |
| PATCH | `/issues/:key/status` | Manager, or the assigned Developer | `{ status: <key of a status of the project>, confirm? }`. A Developer may only follow an arrow of the project's workflow (**409 `TRANSITION_NOT_ALLOWED`** with `details.allowed`); a Manager may skip steps. Unknown key: 400 `UNKNOWN_STATUS`. Moving a parent to a DONE-category status with unfinished subtasks answers **409 `UNFINISHED_SUBTASKS`**; repeat with `confirm: true` to proceed (a warning, not a block). The parent is never completed automatically |
| DELETE | `/issues/:key?confirm=true` | Manager | A parent with subtasks answers **409 `HAS_SUBTASKS`** until `confirm=true`; the subtasks are deleted with it |
| POST | `/issues/:key/subtasks` | Manager, Developer | `{ title, description?, priority?, assigneeId? }`. Type is the project's Subtask type; status = the workflow's start status |

**List filters** (`GET /projects/:projectId/issues`, `GET /projects/:projectId/issues/board`): `status` (keys of the project's statuses), `statusCategory` (`TODO`, `IN_PROGRESS`, `DONE`), `priority`, `typeId` (comma-separated, e.g. `status=TODO,DONE`),
`assignee` (user ids and/or `me` and `unassigned`, comma-separated), `search` (title or key), `includeSubtasks=true`
(subtasks are hidden by default: they are not board cards), `sort` (`created`, `updated`, `priority`, `status`, `key`), `order`
(`asc`/`desc`; for priority, `desc` = High first), `page`, `pageSize` (default 25, max 50).
Different filters combine with **AND**; values inside one filter with **OR**.

Internal (header `X-Internal-API-Key`, never routed by the gateway):

| Method | Path | Purpose |
|---|---|---|
| GET | `/internal/projects/:id/members/:userId/open-issues` | `{ count }`: open issues assigned to a member (the Project Service uses it to warn before removal) |
| GET | `/internal/stats` | `{ issues }` for the admin dashboard |
| POST | `/internal/events` | `{ event, payload }`: the same handler the RabbitMQ consumer will call (see below) |

## Rules
- **Permissions:** view = any member, or an Admin (read-only if not a member); create = Manager, Developer; edit, assign, delete = Manager;
  change status = Manager (any issue) or Developer (only issues assigned to them); Viewers read only.
- **Keys:** `<project key>-<number>`, numbers per project, taken from a counter row locked inside the creating transaction (no duplicates under concurrency, never reused after a delete). Subtasks share the sequence.
- **Assignee:** must be a member of the project, checked against the Project Service without cache.
- **Issue types:** stored as `type_id`. A top-level issue uses a standalone type of the project; the Subtask type is only for subtasks.
- **Subtasks:** one level; the parent must be a top-level issue of a standalone type; they have their own status and assignee; they follow their parent on delete.
- **Caching:** a positive "is a member with role X" answer is reused for `MEMBERSHIP_CACHE_TTL_SECONDS` (default 30), so a removal or role change reaches this service within that time. Issue types are cached for an hour (they never change). The workflow is cached for 30 seconds and dropped on `workflow.updated`; status changes always read it fresh.
- **If Project is down** requests answer 503; **if Identity is down** responses still work with `name: null`.

## Events
Emitted (logged only until RabbitMQ exists, ids only): `issue.assigned`, `issue.status_changed`.
Handled by `src/events/handlers.js` (idempotent): `member.removed` (unassign that user's open issues in the project),
`project.deleted` (delete the project's issues), `user.deactivated` / `user.deleted` (unassign their open issues everywhere).
Until the broker is added nothing calls them automatically, so a removed member's issues stay assigned and a deleted project's issues remain;
`POST /internal/events` runs the same code by hand.

## Project structure
```
src/
  app.js, server.js, config.js, logger.js
  db/          pool, migrate, migrations/*.sql
  domain/      permissions.js, issueRules.js, issueQuery.js   (pure rules, unit-tested)
  middleware/  auth (JWT + internal key), validate, errorHandler
  routes/      issues.routes.js, internal.routes.js
  services/    issueService, projectClient, identityClient, serviceHttp
  validation/  zod schemas
  events/      publisher.js (outgoing), handlers.js (incoming)
tests/         unit tests (node:test)
```

## Workflows
Statuses belong to the project's workflow (owned by the Project Service). `issues.status` holds the status **key** and
`issues.status_category` its category (`TODO`, `IN_PROGRESS`, `DONE`); everything that asks "is it finished?" (sprints,
progress, burndown, open issues of a member) reads the category, so a Cancelled status counts as finished too.
On `workflow.updated` the issues of removed statuses move to the chosen replacement and categories are refreshed (idempotent).
Rules: `src/domain/workflowRules.js`.

## Deadlines
`issues.due_date` (migration `007_due_date.sql`) is an optional `YYYY-MM-DD` day on issues and subtasks, sent as `dueDate`
(`null` clears it). Anyone who can create an issue may set it on creation; afterwards only a Manager edits it, like the other fields.
Changes are recorded in the activity history (`ISSUE_UPDATED`, `changes.dueDate: { from, to }`).
List filter `due=overdue|soon|none`: overdue means the date has passed, soon means today to 3 days ahead (`DUE_SOON_DAYS`);
both leave out finished (DONE-category) issues. `sort=due` orders by date with undated issues last. "Today" is the server's UTC day.

## My tasks
`GET /issues/mine` returns `{ data, total, limit, today }`: issues and subtasks assigned to the caller whose status is not in the
DONE category, at most 200 (`MY_TASKS_LIMIT`). Order (`src/domain/myTasks.js`): overdue first, then due within 3 days, then
the rest; inside each group High priority first, then the earliest due date (none last), then the most recently updated.
Each item is the normal list item plus `projectKey`, `parentTitle` and `statusInfo { key, name, color, category }`, because one
page mixes projects with different workflows. Removing a member unassigns their open work through an event; until that
arrives, projects the caller no longer belongs to are left out. `projectId` limits the list to one project.

## Board
`GET /projects/:projectId/issues/board` (any member or admin) returns `{ sprint, columns: [{ status: { key, name, color, category }, total, issues[] }], limit }`:
one column per status of the project's workflow, in its order, each with `{ total, issues[] }` with at most 50 cards (`total` is the real count). Filters: `priority`, `typeId`, `assignee` (`me`, `unassigned`, ids),
`search`, `includeSubtasks`. Order inside a column: High first, then most recently updated (DONE-category columns: latest first). There is no manual card
order yet. Moving a card is the normal `PATCH /issues/:key/status`, so the same rules and the "unfinished subtasks" confirmation apply.

## Comments and @mentions

| Method | Path | Who |
|---|---|---|
| GET | `/issues/:key/comments?page&pageSize` | any project member (oldest first) |
| POST | `/issues/:key/comments` `{ body }` | Manager, Developer |
| PATCH | `/issues/:key/comments/:commentId` `{ body }` | the author only |
| DELETE | `/issues/:key/comments/:commentId` | the author, or a Manager |

- A mention is stored in the body as `@[<user id>]`; the response returns `mentions: [{id, name}]` so a rename never breaks it.
- Mentioned people must be members of the project (checked fresh, max 10), otherwise `400 MENTION_NOT_MEMBER`.
- Events (outbox, same transaction): `comment.created` and, when an edit adds new people, `comment.mention_added`.
- Migration `003_comments.sql` runs on start. Comments are deleted with their issue.

## Sprints and the backlog

Table `sprints` (+ `sprint_extensions`), and a nullable `issues.sprint_id` (NULL = backlog). The database allows only one ACTIVE sprint per project (partial unique index).
Everything below is under `/projects/:projectId/sprints`; anyone who can see the project reads, only a Manager writes.

| Method | Path | What |
|---|---|---|
| GET | `/` | Active, planned, then past sprints (newest first), with live counts |
| POST | `/` | Create `{name, goal?, startDate, endDate}` (longest allowed: the system setting `maxSprintDays`, default 28; extending is not limited by it) |
| PATCH | `/:sprintId` | Edit name/goal; dates only while Planned |
| DELETE | `/:sprintId` | Planned only; its issues return to the backlog |
| POST | `/move` | `{issueKeys, sprintId \| null}` plan: move top-level issues (subtasks follow) into a sprint or back to the backlog |
| POST | `/:sprintId/start` | Needs at least one issue and no other active sprint |
| POST | `/:sprintId/complete` | One transaction: not-Done issues (and their subtasks) return to the backlog without an assignee; Done issues stay as history; `completedCount` / `unfinishedCount` saved |
| POST | `/:sprintId/extend` | `{endDate, reason?}` active only, later than the current end and not in the past |

- Backlog = `GET /projects/:projectId/issues?sprint=none&sort=backlog` (priority, then oldest first). `?sprint=<id>` lists one sprint's issues.
- `GET /projects/:projectId/issues/board` now returns `{ sprint, columns }` and shows only the active sprint (`sprint: null` and empty columns when none).
- A sprint is "overdue" when it is active and its end date has passed (no automatic completion).
- New issues start in the backlog; a new subtask joins its parent's sprint.

## Activity log and dashboard

Table `activity` (migration `005_activity.sql`): one row per action, written in the same transaction as the action. Actions: `ISSUE_CREATED`, `ISSUE_UPDATED`, `ISSUE_ASSIGNED`, `STATUS_CHANGED`, `ISSUE_DELETED`, `ISSUE_SPRINT_CHANGED`, `SPRINT_CREATED/UPDATED/DELETED/STARTED/COMPLETED/EXTENDED`, `MEMBER_ADDED`, `MEMBER_REMOVED`, `WORKFLOW_UPDATED`. `STATUS_CHANGED` details: `{ from, to, fromName, toName, fromCategory, toCategory }`.
Member events come from the Project Service through RabbitMQ (the row carries the event id, so a redelivery adds nothing). Edits record which fields changed, never the long text.

| Method | Path | What |
|---|---|---|
| GET | `/projects/:projectId/activity?page&pageSize` | Project feed, newest first (any member; an admin may read) |
| GET | `/issues/:key/activity?page&pageSize` | History of one issue |
| GET | `/projects/:projectId/dashboard` | Counts by status (`byStatus: [{ status, count }]`, one per workflow status), priority, assignee; backlog size; active sprint and burndown; the 10 latest activities |

- Counts by status, priority and assignee include subtasks. Sprint progress and burndown count top-level issues, like the sprint counts.
- Burndown (no story points): for each day of the active sprint, the issues not in a DONE-category status at the end of that day, rebuilt from the logged status moves (UTC days); the ideal line runs straight from the total to 0 over the sprint's current dates, so it is recalculated after an extension. It uses the issues that are in the sprint now (an issue added late counts from day one).
