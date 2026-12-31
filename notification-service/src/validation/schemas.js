import { z } from 'zod';

const uuid = z.string().uuid('Invalid id');
const boolString = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

export const idParamSchema = z.object({ id: uuid });

export const listQuerySchema = z.object({
  unread: boolString,
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const internalEventSchema = z.object({
  id: uuid.optional(),
  event: z.string().min(1).max(100),
  payload: z.record(z.string(), z.unknown()),
});
