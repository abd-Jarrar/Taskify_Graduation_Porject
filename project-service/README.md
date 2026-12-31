# Taskify - Project Service

Projects, project members (per-project roles), issue types and workflows (statuses and the allowed moves between them). Owns the `projects`, `project_members` and
`issue_types` tables in its **own database** (`project_db`). Calls the Identity Service's `/internal` API to look up
users by exact email and to embed names and avatars in its responses.

**Stack:** Node.js 20+ (ESM), Express 4, PostgreSQL 14+, zod. No CORS (the gateway owns it).

## Quick start
```bash
cp .env.example .env     # DATABASE_URL -> your project_db, same JWT_ACCESS_SECRET and INTERNAL_API_KEY as Identity
# create the database once:  CREATE DATABASE project_db;
npm install
npm run dev              # migrations run automatically, listens on :4002
npm test
```
Identity must be running (member lookup and names depend on it). Clients reach this service only through the
gateway: `http://localhost:4000/api/projects/...`.

## API (paths as the service sees them; clients prefix `/api`)
All need `Authorization: Bearer <accessToken>`. Errors: `{ "error": { "code", "message", "details"? } }`.

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/projects` | any user | `{ name, key, description?, issueTypes? }`. Creator becomes **Manager**. Project, membership and types are created in one transaction |
| GET | `/projects?page&pageSize&search&scope` | any user | `scope=mine` (default) or `all` (admins only) |
| GET | `/projects/:id` | member or admin | Includes `myRole`, `memberCount`, `issueTypes`. Non-members get **404**, not 403 |
| PATCH | `/projects/:id` | Manager | `{ name?, description? }`. The key never changes |
| DELETE | `/projects/:id` | Manager or admin | Permanent. Emits `project.deleted` |
| GET | `/projects/:id/issue-types` | member or admin | Frozen after creation |
| GET | `/projects/:id/members?page&pageSize` | member or admin | Each member includes `user` (name, avatar) |
| GET | `/projects/:id/members/lookup?email=` | Manager or admin | Exact-email **preview** (step 1 of Direct Add): one user or 404, never a list |
| POST | `/projects/:id/members` | Manager or admin | `{ email, role }` (step 2). 409 if already a member, 400 if deactivated. Emits `member.added` |
| PATCH | `/projects/:id/members/:userId` | Manager or admin | `{ role }`. The last Manager cannot be demoted |
| DELETE | `/projects/:id/members/:userId` | Manager or admin; or yourself | Removing yourself = leaving. The last Manager cannot be removed or leave. Emits `member.removed` |

Internal (header `X-Internal-API-Key`, never routed by the gateway), for the Issue Service:

| Method | Path | Returns |
|---|---|---|
| GET | `/internal/projects/:id` | `{ id, key, name }` |
| GET | `/internal/projects/:id/members` | `{ data: [{ userId, role }] }`. Everyone in the project (workload analysis) |
| GET | `/internal/projects/:id/members/:userId` | `{ isMember, role, projectKey, ... }`. Is this user a member, and with which role? |
| GET | `/internal/projects/:id/issue-types` | The project's types (cacheable forever: they never change) |
| GET | `/internal/projects/:id/workflow` | The project's statuses and arrows (can change: cache briefly) |
| GET | `/internal/stats` | `{ projects, memberships }` for the admin dashboard |

## Rules
- **Roles:** Manager (everything), Developer, Viewer. The same user can have different roles in different projects.
- **Permissions:** view = any member or an admin; edit settings = Manager only; delete = Manager or admin; manage members = Manager or admin (so a project that lost its Manager can be rescued).
- **Project key:** 2-10 characters (letters and digits, starting with a letter), upper-cased, globally unique, **immutable**.
- **Issue types** are chosen at creation only. `Task` is mandatory; `Bug` and `Story` may be removed; at most 10 custom types;
  names are unique per project (case-insensitive); `Subtask` (added by the system) and `Epic` are reserved.
  Default when `issueTypes` is omitted: Task, Bug, Story (+ Subtask).
- **Workflow** (`src/domain/workflow.js`): each project designs its statuses and draws arrows between them.
  An arrow from A to B means an issue in A may move to B; the arrows leaving a status are the only ways out of it.
  A status has a `key` (never changes, stored on issues), a name, a colour and a category (`TODO`, `IN_PROGRESS`, `DONE`;
  DONE statuses such as Done or Cancelled count as finished). Rules: 2-12 statuses, unique names, exactly one start status
  (not DONE), at least one DONE status, every status reachable from the start. Default: To Do, In Progress, Done, every move allowed.
  - `POST /projects` accepts `workflow: { statuses: [{ ref, name, color?, category, x?, y? }], start: ref, transitions: [{ from, to }] }`.
    `ref` is any temporary text; the server gives keys from the names (`Code review` -> `CODE_REVIEW`).
  - `GET /projects/:id/workflow` (any member) and `PUT /projects/:id/workflow` (Manager): same body plus
    `replacements: { removedKey: ref }`. A saved status keeps its key when its `ref` is that key, so renaming keeps its issues.
    Every removed status needs a replacement; the Issue Service moves the issues when it receives `workflow.updated`.
- **Last Manager** can never be removed, demoted or leave. Enforced under a row lock, so two simultaneous requests can't both succeed.
- **Names in responses:** users are embedded as `{ id, name, email?, avatarUrl }`. A deleted user shows as "Deleted user";
  if Identity is down, responses still work with `name: null` (member lookup, which needs Identity, answers 503).
- **Events** (`src/events/publisher.js`, through the outbox to RabbitMQ or directly over HTTP): `member.added`, `member.removed`, `project.deleted`, `workflow.updated`.
  The Issue Service unassigns a removed member's open issues and deletes a deleted project's issues.
  Handled: `user.deleted` removes the person from every project. If they were the only Manager, an admin can add another.

## Project structure
```
src/
  app.js, server.js, config.js, logger.js
  db/          pool, migrate, migrations/*.sql
  domain/      issueTypes.js, permissions.js   (pure rules, unit-tested)
  middleware/  auth (JWT + internal key), validate, errorHandler
  routes/      projects.routes.js, internal.routes.js
  services/    projectService, memberService, identityClient
  validation/  zod schemas
  events/      publisher (outbox), broker (RabbitMQ), http (without RabbitMQ), handlers
tests/         unit tests (node:test)
```
