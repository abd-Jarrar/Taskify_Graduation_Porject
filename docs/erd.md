# Database design (ERD)

Taskify has four databases, one per service. The API Gateway stores nothing.
These diagrams follow the migration files in each service's `src/db/migrations/` folder. If you add a migration, update this page too.

**How to read them:** PK = primary key, FK = foreign key, UK = unique. "Optional" means the column may be empty (NULL).
The `schema_migrations` table, which each database uses to remember which migrations have run, is left out.

## Overview: who owns what

Solid arrows are real foreign keys, inside one database. Dotted arrows are ids that belong to another service: the id is stored, but the database does not enforce it.

```mermaid
flowchart LR
  subgraph issue_db["issue_db (Issue Service)"]
    issues
    comments
    sprints
    sprint_extensions
    activity
    issue_counters
  end
  subgraph project_db["project_db (Project Service)"]
    projects
    project_members
    issue_types
    statuses
    status_transitions
  end
  subgraph identity_db["identity_db (Identity Service)"]
    users
    refresh_tokens
    admin_audit_log
    system_settings
  end
  subgraph notification_db["notification_db (Notification Service)"]
    notifications
    processed_events
  end

  refresh_tokens --> users
  project_members --> projects
  issue_types --> projects
  statuses --> projects
  status_transitions --> statuses
  comments --> issues
  issues --> sprints
  sprint_extensions --> sprints

  project_members -. user_id .-> users
  issues -. "assignee_id, reporter_id" .-> users
  comments -. author_id .-> users
  issues -. project_id .-> projects
  issues -. type_id .-> issue_types
  issues -. "status (key)" .-> statuses
  sprints -. project_id .-> projects
  notifications -. user_id .-> users
  notifications -. project_id .-> projects
```

To keep the picture readable, it shows the main links only. Other ids that point to another service are `projects.created_by`, `project_members.added_by`, `sprints.created_by`, `sprint_extensions.by_user_id`, `activity.actor_id`, `activity.project_id`, `issue_counters.project_id` and the user ids in `comments.mentions`.

**Why are there no foreign keys between services?** Each service owns its data and can run, change and restart on its own, so PostgreSQL cannot check an id that lives in another database. The services keep the data correct in two other ways:
- **Before saving**, they ask the owner. For example, the Issue Service asks the Project Service whether the assignee is a member.
- **After a change**, they send an event. For example, when a project is deleted, the Issue Service deletes its issues.

## identity_db

```mermaid
erDiagram
  users ||--o{ refresh_tokens : "has"

  users {
    uuid id PK
    varchar name
    varchar email UK "stored in lower case"
    varchar password_hash "bcrypt"
    text avatar_url "optional"
    varchar global_role "ADMIN or MEMBER"
    boolean is_active
    timestamptz created_at
    timestamptz updated_at
  }
  refresh_tokens {
    uuid id PK
    uuid user_id FK
    char token_hash UK "SHA-256"
    timestamptz expires_at
    timestamptz revoked_at "optional"
    timestamptz rotated_at "optional, when it was exchanged for a new one"
    uuid replaced_by FK "optional, the token that replaced it"
    timestamptz created_at
  }
  admin_audit_log {
    bigint id PK
    uuid actor_id "the admin"
    varchar actor_email "copy"
    varchar action
    uuid target_id "optional"
    varchar target_email "optional, copy"
    jsonb details
    timestamptz created_at
  }
  system_settings {
    boolean id PK "always true"
    varchar system_name
    boolean allow_registration
    int max_sprint_days "1 to 90"
    timestamptz updated_at
  }
  outbox {
    bigint id PK
    uuid event_id
    text event
    jsonb payload
    timestamptz created_at
    timestamptz published_at "optional"
  }
```

- Deleting a user deletes their refresh tokens.
- Passwords and refresh tokens are never stored as plain text, only as hashes.
- `admin_audit_log` has no foreign key to `users` on purpose, and keeps a copy of the emails. The log must survive when a user is deleted.
- `system_settings` can only ever hold one row, because its key can only be `true`.

## project_db

```mermaid
erDiagram
  projects ||--o{ project_members : "has"
  projects ||--o{ issue_types : "defines"
  projects ||--o{ statuses : "has"
  statuses ||--o{ status_transitions : "arrow from"
  statuses ||--o{ status_transitions : "arrow to"

  projects {
    uuid id PK
    varchar key UK "such as PRJ, never changes"
    varchar name
    text description
    uuid created_by "user id"
    timestamptz created_at
    timestamptz updated_at
  }
  project_members {
    uuid project_id PK, FK
    uuid user_id PK "user id"
    varchar role "MANAGER, DEVELOPER or VIEWER"
    uuid added_by "user id"
    timestamptz joined_at
  }
  issue_types {
    uuid id PK
    uuid project_id FK
    varchar name "unique in the project"
    varchar icon
    char color
    varchar category "STANDALONE, CHILD or CONTAINER"
    boolean is_system
    int position
    timestamptz created_at
  }
  statuses {
    uuid id PK
    uuid project_id FK
    varchar key "such as WAITING, never changes, unique in the project"
    varchar name "unique in the project"
    char color
    varchar category "TODO, IN_PROGRESS or DONE"
    int position
    int x "place on the workflow map"
    int y
    boolean is_start "exactly one per project"
  }
  status_transitions {
    uuid project_id PK, FK
    varchar from_key PK, FK
    varchar to_key PK, FK
  }
  outbox {
    bigint id PK
    uuid event_id
    text event
    jsonb payload
    timestamptz created_at
    timestamptz published_at "optional"
  }
```

- `project_members` links users and projects (many to many). Its key is the pair (`project_id`, `user_id`), so a user cannot be added to the same project twice.
- The role is stored per project, so one person can be a Manager in one project and a Viewer in another.
- Deleting a project deletes its members and issue types.
- Issue type names are unique inside a project, ignoring upper and lower case.
- **Workflow:** each project has its own `statuses` and the arrows between them (`status_transitions`). An arrow from A to B means an issue in A may move to B; the arrows leaving a status are the only ways out of it (a Manager may skip steps). Issues store the status `key`, which never changes, so a status can be renamed without touching its issues. The `category` tells the other services what a status means: statuses in the DONE category (Done, Cancelled, ...) count as finished.

## issue_db

```mermaid
erDiagram
  issues |o--o{ issues : "has subtasks"
  issues ||--o{ comments : "has"
  issues ||--o{ issue_reminders : "reminded about"
  sprints |o--o{ issues : "contains"
  sprints ||--o{ sprint_extensions : "extended by"

  issues {
    uuid id PK
    uuid project_id "project id"
    varchar project_key "copy"
    int number "unique in the project"
    varchar key UK "such as PRJ-12"
    uuid type_id "issue type id"
    varchar title
    text description
    varchar priority "LOW, MEDIUM or HIGH"
    varchar status "key of a status of the project's workflow"
    varchar status_category "TODO, IN_PROGRESS or DONE"
    uuid assignee_id "optional, user id"
    uuid reporter_id "user id"
    uuid parent_id FK "optional, set for subtasks"
    uuid sprint_id FK "optional, empty = backlog"
    date due_date "optional deadline"
    timestamptz completed_at "optional, when it was finished"
    timestamptz created_at
    timestamptz updated_at
  }
  comments {
    uuid id PK
    uuid issue_id FK
    uuid author_id "user id"
    text body
    uuid[] mentions "user ids"
    timestamptz created_at
    timestamptz updated_at
    timestamptz edited_at "optional"
  }
  sprints {
    uuid id PK
    uuid project_id "project id"
    varchar name
    text goal
    date start_date
    date end_date
    varchar status "PLANNED, ACTIVE or COMPLETED"
    int extended_count
    int completed_count "optional, set on completion"
    int unfinished_count "optional, set on completion"
    timestamptz started_at "optional"
    timestamptz completed_at "optional"
    uuid created_by "user id"
    timestamptz created_at
  }
  sprint_extensions {
    uuid id PK
    uuid sprint_id FK
    date from_date
    date to_date
    text reason
    uuid by_user_id "user id"
    timestamptz created_at
  }
  activity {
    uuid id PK
    uuid project_id "project id"
    uuid issue_id "optional"
    varchar issue_key "optional, copy"
    uuid sprint_id "optional"
    varchar sprint_name "optional, copy"
    uuid actor_id "user id"
    varchar action
    jsonb details
    uuid source_event_id UK "optional"
    timestamptz created_at
  }
  issue_reminders {
    uuid issue_id PK, FK
    uuid user_id PK "the assignee reminded"
    varchar kind PK "DUE_TOMORROW or OVERDUE"
    date due_date PK
    timestamptz sent_at
  }
  issue_counters {
    uuid project_id PK "project id"
    int last_number
  }
  outbox {
    bigint id PK
    uuid event_id
    text event
    jsonb payload
    timestamptz created_at
    timestamptz published_at "optional"
  }
```

- **Subtasks** are issues with a `parent_id`. Deleting the parent deletes its subtasks, and deleting an issue deletes its comments.
- **The backlog** is not a table. An issue with no `sprint_id` is in the backlog. Deleting a sprint sends its issues back there.
- **One active sprint per project:** a partial unique index enforces this in the database, so it holds even if two Managers press Start at the same moment.
- **Issue numbers:** `issue_counters` holds the last number used in each project. The row is locked while an issue is created, so two people creating issues together never get the same key.
- **Reminders:** `issue_reminders` remembers which due date reminders were sent, so nobody gets the same one twice.
- **Activity** has no foreign keys on purpose, and keeps copies of the issue key and sprint name. The history stays readable after the issue or sprint is deleted.

## notification_db

```mermaid
erDiagram
  notifications {
    uuid id PK
    uuid user_id "the recipient"
    text type "such as ISSUE_ASSIGNED"
    uuid project_id "optional, project id"
    text message
    jsonb data "ids used to build links"
    timestamptz read_at "optional, empty = unread"
    timestamptz created_at
  }
  processed_events {
    uuid event_id PK
    timestamptz processed_at
  }
```

- The types are `MEMBER_ADDED`, `ISSUE_ASSIGNED`, `ISSUE_STATUS_CHANGED`, `COMMENT_ADDED` and `COMMENT_MENTION`.
- `processed_events` remembers which events were already handled. RabbitMQ may deliver the same event twice, and this stops a user from getting the same notification twice.

## What is the outbox table for?

Identity, Project and Issue each have an `outbox` table, because these three services publish events.
Saving a change and sending a message to RabbitMQ are two separate steps, and a crash between them would lose the message. So the service writes the event to its own `outbox` in the same transaction as the change: either both are saved or neither is. A background job then sends the waiting rows to RabbitMQ and fills in `published_at`.
