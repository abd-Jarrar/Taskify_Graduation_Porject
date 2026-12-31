import { z } from 'zod';

const uuid = z.string().uuid('Invalid id');
const role = z.enum(['MANAGER', 'DEVELOPER', 'VIEWER']);
const email = z.string().trim().toLowerCase().email('Invalid email').max(254);

export const idParamSchema = z.object({ id: uuid });
export const memberParamSchema = z.object({ id: uuid, userId: uuid });

const issueTypeInput = z.object({
  name: z.string().max(60),
  icon: z.string().max(30).optional(),
  color: z.string().max(7).optional(),
});

// Statuses and arrows; the rules (names, start status, reachability...) are in domain/workflow.js.
const ref = z.string().min(1).max(40);
const workflowInput = z.object({
  statuses: z.array(z.object({
    ref,
    key: z.string().max(30).optional(), // a suggestion for a new status; ignored when taken or invalid
    name: z.string().max(60),
    color: z.string().max(7).optional(),
    category: z.string().max(12),
    x: z.number().optional(),
    y: z.number().optional(),
  })).max(20),
  start: ref,
  transitions: z.array(z.object({ from: ref, to: ref })).max(200).default([]),
});

export const updateWorkflowSchema = workflowInput.extend({
  // removed status key -> ref of the status that receives its issues
  replacements: z.record(z.string().max(30), ref).default({}),
});

export const createProjectSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  key: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,9}$/, 'Key must be 2-10 characters: letters and digits, starting with a letter'),
  description: z.string().trim().max(2000).default(''),
  issueTypes: z.array(issueTypeInput).max(14).optional(),
  workflow: workflowInput.optional(),
});

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().max(2000).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

export const listProjectsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  scope: z.enum(['mine', 'all']).default('mine'),
});

export const listMembersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export const lookupQuerySchema = z.object({ email });
export const addMemberSchema = z.object({ email, role });
export const changeRoleSchema = z.object({ role });

// POST /internal/events (events without a broker)
export const internalEventSchema = z.object({
  event: z.string().min(1).max(100),
  payload: z.object({ userId: uuid.optional() }).passthrough(),
});
