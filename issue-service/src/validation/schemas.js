import { z } from 'zod';
import { daysInRange, MAX_REPORT_DAYS, shiftDay } from '../domain/reportRules.js';
import { clientToday } from '../utils/clientDay.js';

const uuid = z.string().uuid('Invalid id');
const priority = z.enum(['LOW', 'MEDIUM', 'HIGH']);
// A status key of the project's workflow (the Project Service owns the list; the service checks it).
const status = z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{0,29}$/, 'Invalid status');
const statusCategory = z.enum(['TODO', 'IN_PROGRESS', 'DONE']);
const boolString = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

// Comma-separated list in a query string: ?status=TODO,DONE
const csv = (item, max) =>
  z
    .string()
    .transform((s) => [...new Set(s.split(',').map((x) => x.trim()).filter(Boolean))])
    .pipe(z.array(item).max(max))
    .optional();

export const projectParamSchema = z.object({ projectId: uuid });

export const keyParamSchema = z.object({
  key: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,9}-[1-9]\d{0,8}$/, 'Invalid issue key'),
});

// A calendar day, 'YYYY-MM-DD' (used by sprints and due dates).
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD').refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), 'Invalid date')
  .refine((v) => v >= '0001-01-01', 'Date out of range'); // PostgreSQL has no year 0
const dueDate = day.nullable().optional(); // null clears it

// The ends of a date range in a query string (calendar, reports), away from the edge so days can be added.
const rangeDay = day.refine((v) => v <= '9999-12-01', 'Date out of range');
const checkRange = (maxDays) => ({ from, to }, ctx) => {
  if (to < from) ctx.addIssue({ code: 'custom', path: ['to'], message: 'The end date cannot be before the start date' });
  else if (daysInRange(from, to) > maxDays) ctx.addIssue({ code: 'custom', path: ['to'], message: `At most ${maxDays} days` });
};

const title = z.string().trim().min(1, 'Title is required').max(200);
const description = z.string().max(20000);

export const createIssueSchema = z.object({
  title,
  description: description.default(''),
  typeId: uuid.optional(),
  priority: priority.default('MEDIUM'),
  status: status.optional(), // default: the workflow's start status
  assigneeId: uuid.nullable().optional(),
  dueDate,
});

export const createSubtaskSchema = z.object({
  title,
  description: description.default(''),
  priority: priority.default('MEDIUM'),
  assigneeId: uuid.nullable().optional(),
  dueDate,
});

export const updateIssueSchema = z
  .object({
    title: title.optional(),
    description: description.optional(),
    priority: priority.optional(),
    typeId: uuid.optional(),
    assigneeId: uuid.nullable().optional(),
    dueDate,
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

export const changeStatusSchema = z.object({
  status,
  confirm: z.boolean().default(false),
});

export const deleteQuerySchema = z.object({ confirm: boolString });

export const listIssuesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
  status: csv(status, 12),
  statusCategory: csv(statusCategory, 3),
  priority: csv(priority, 3),
  typeId: csv(uuid, 15),
  assignee: csv(z.union([z.literal('me'), z.literal('unassigned'), uuid]), 10),
  search: z.string().trim().max(100).optional(),
  includeSubtasks: boolString,
  sprint: z.union([z.literal('none'), uuid]).optional(),
  // overdue = open and the due date has passed; soon = open and due within DUE_SOON_DAYS; none = no due date
  due: z.enum(['overdue', 'soon', 'none']).optional(),
  sort: z.enum(['created', 'updated', 'priority', 'status', 'key', 'backlog', 'due', 'score']).default('created'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

// "My tasks": the caller's open work in every project, optionally one project only.
// With dueFrom and dueTo only the tasks due in those days (the calendar).
export const myTasksQuerySchema = z.object({ projectId: uuid.optional(), dueFrom: rangeDay.optional(), dueTo: rangeDay.optional() });

// The project calendar: issues and subtasks due from..to. A month page shows at most 6 weeks.
const MAX_CALENDAR_DAYS = 62;
export const calendarQuerySchema = z.object({
  from: rangeDay,
  to: rangeDay,
  priority: csv(priority, 3),
  typeId: csv(uuid, 15),
  assignee: csv(z.union([z.literal('me'), z.literal('unassigned'), uuid]), 10),
  openOnly: boolString,
}).superRefine(checkRange(MAX_CALENDAR_DAYS));

// ---------------------------------------------------------------- reports
const reportRange = {
  // Default: the last 30 days, today included.
  from: rangeDay.optional(),
  to: rangeDay.optional(),
};
const withDefaults = (q) => {
  const to = q.to ?? clientToday();
  return { ...q, to, from: q.from ?? shiftDay(to, -29) };
};
export const reportQuerySchema = z.object(reportRange).transform(withDefaults).superRefine(checkRange(MAX_REPORT_DAYS));
export const reportCsvQuerySchema = z.object({
  ...reportRange,
  content: z.enum(['issues', 'people']).default('issues'),
  lang: z.enum(['en', 'ar']).default('en'),
}).transform(withDefaults).superRefine(checkRange(MAX_REPORT_DAYS));

// The board shows every status as a column, so it takes the list filters except status and paging.
export const boardQuerySchema = listIssuesQuerySchema.pick({
  priority: true,
  typeId: true,
  assignee: true,
  search: true,
  includeSubtasks: true,
});

export const internalMemberParamSchema = z.object({ id: uuid, userId: uuid });

export const internalEventSchema = z.object({
  id: uuid.optional(),
  occurredAt: z.string().datetime().optional(),
  event: z.enum(['member.added', 'member.removed', 'project.deleted', 'user.deactivated', 'user.deleted', 'workflow.updated']),
  payload: z.object({ projectId: uuid.optional(), userId: uuid.optional() }).passthrough(),
});

// ---------------------------------------------------------------- comments
export const activityQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const commentBodySchema = z.object({ body: z.string().trim().min(1, 'Comment cannot be empty').max(5000) });
export const commentParamSchema = keyParamSchema.extend({ commentId: uuid });
export const listCommentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

// ---------------------------------------------------------------- sprints
export const sprintParamSchema = z.object({ projectId: uuid, sprintId: uuid });
export const createSprintSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  goal: z.string().trim().max(1000).default(''),
  startDate: day,
  endDate: day,
});
export const updateSprintSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    goal: z.string().trim().max(1000).optional(),
    startDate: day.optional(),
    endDate: day.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });
export const extendSprintSchema = z.object({ endDate: day, reason: z.string().trim().max(500).default('') });
export const moveIssuesSchema = z.object({
  issueKeys: z.array(keyParamSchema.shape.key).min(1).max(50),
  sprintId: uuid.nullable(),
});
