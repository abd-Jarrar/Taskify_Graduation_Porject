# Taskify - Frontend

React 18 + Vite single-page app, in **English and Arabic** (the language switch is in the top bar and on the login pages;
Arabic turns the whole layout right-to-left). It talks only to the API Gateway, under `/api`.

## Run (development)
```bash
cp .env.example .env     # only needed if your gateway is not at http://localhost:4000
npm install
npm run dev              # http://localhost:5173
npm test                 # checks that ar.js and en.js have the same keys and placeholders
```
The backend (gateway + the four services, ideally with RabbitMQ) must be running. In development Vite forwards `/api`
to the gateway, so no CORS setup is needed.

## What is in it
| Page | What you can do |
|---|---|
| Login / Sign up | Register, log in; the session refreshes itself and ends cleanly when it cannot |
| Projects | Your projects (admins can switch to all projects), search, create a project with its issue types (Task, Bug, Story and up to 10 of your own) and its workflow, drawn as a map: boxes are statuses, arrows the allowed moves |
| My tasks | Every open issue and subtask assigned to you, across all your projects, in three groups: overdue, due within 3 days, everything else, each by smart priority. Shown as a list or on a calendar. Filter by project; click a task to open it in its project |
| Project > Calendar | A month with every issue and subtask on its due date, coloured by urgency. Filters: assignee, priority, hide finished. On a phone it is a list of the days that have work |
| Project > Reports | Workload: open work and load level per person, assignment suggestions a Manager applies with one click. Report: what was created and finished in a range of days, on time or late, per person; CSV export |
| Project > Board | One column per status of the project's workflow. Drag a card to change its status (only the columns its workflow allows light up); every card also has a "move to" menu, listing only allowed statuses, for keyboards and touch screens. Filters: search, assignee, priority, type, subtasks. A Manager moves any card, a Developer only the cards assigned to them, a Viewer none |
| Project > Issues | Filters (status, priority, type, assignee incl. "me" and "unassigned", due date, search), sort, pagination, show subtasks, create an issue |
| Issue window | Details, edit (Manager), change status (the assignee along the workflow's arrows; a Manager may also skip steps) with the "unfinished subtasks" warning, subtasks with progress, delete (Manager) with confirmation |
| Project > Members | Add by exact email with a preview and role, change role, remove, leave (with a warning listing the open issues that will become unassigned) |
| Project > Settings | Edit name and description (Manager), delete the project by typing its key (Manager / admin) |
| Bell | Unread count (checked every 30 s and when the window gains focus), list, mark one or all as read, click to open the issue |
| Profile | Photo, name and password |
| Settings (admin) | System name, longest sprint, whether people can sign up by themselves |
| Users (admin) | List with filters, create, change role, deactivate / activate, reset password, delete |

## How it is organised
- `src/api/client.js` - the only code that calls the backend (token refresh, error type). `src/api/hooks.js` - small loading helpers.
- `src/i18n/` - `en.js` and `ar.js` (same keys), `translate.js` (pure), `index.jsx` (provider; sets `lang` and `dir` on the page).
  Server error codes are translated through `err.<CODE>`; an unknown code shows the server's English text.
- `src/pages/` one file per page; `src/components/project/` the project tabs and the issue window.
- Look and feel: indigo theme, inline SVG icons (`components/Icon.jsx`), logo (`components/Logo.jsx`), split-screen login and sign up (`components/AuthLayout.jsx`). Styling is plain CSS (`src/styles.css`) using logical properties, so Arabic mirrors correctly without extra rules.

## Known limits (honest list)
- Not yet: reordering cards inside a column, avatar upload.
- Tokens are kept in `localStorage`; fine for this project, but any injected script could read them. React escapes all text, and the app never renders raw HTML.
- Dates and numbers use Latin digits in Arabic on purpose (so keys like WEB-12 read the same in both languages).
- A production build (`npm run build`, output in `dist/`) must be served from the same origin as `/api`, or set `VITE_API_URL` and the gateway's `CORS_ORIGIN`.

## Workflow map
`src/components/WorkflowEditor.jsx` (plain SVG, no library) is used in the create-project form and in Settings (Manager edits, others view).
Drag a box to move it, drag from its ● to another box to draw an arrow, click an arrow to remove it. The side panel edits the selected
status (name, colour, meaning, start status) and has a "Can move to" checklist for keyboards and touch screens. The rules
(`src/lib/workflow.js`) are the Project Service's, checked live. Removing a status that has issues asks where they should go.

## Dashboard, Activity and History

Project tabs: **Dashboard** (counts, sprint progress, burndown, recent activity), **Activity** (the whole project feed) and a **History** section in the issue window. Entry sentences are built in `src/lib/activityText.js` from the action and its details, so both languages stay in sync (tests check every action in English and Arabic).
