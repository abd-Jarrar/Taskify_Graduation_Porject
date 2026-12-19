import { z } from 'zod';

const email = z.string().trim().toLowerCase().email('Invalid email').max(254);

// bcrypt only uses the first 72 bytes, so cap there.
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter')
  .regex(/\d/, 'Password must contain at least one number');

const name = z.string().trim().min(2, 'Name must be at least 2 characters').max(100);
const role = z.enum(['ADMIN', 'MEMBER']);
const auditActions = ['USER_CREATED', 'ROLE_CHANGED', 'USER_DEACTIVATED', 'USER_ACTIVATED', 'PASSWORD_RESET', 'USER_DELETED', 'SETTINGS_UPDATED'];

export const registerSchema = z.object({ name, email, password });

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(72),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(200),
});

export const updateProfileSchema = z
  .object({ name: name.optional() })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(72),
  newPassword: password,
});

export const idParamSchema = z.object({ id: z.string().uuid('Invalid id') });

export const adminCreateUserSchema = z.object({
  name,
  email,
  password,
  role: role.default('MEMBER'),
});

export const adminListUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  role: role.optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

export const adminChangeRoleSchema = z.object({ role });
export const adminSetStatusSchema = z.object({ isActive: z.boolean() });
export const adminResetPasswordSchema = z.object({ newPassword: password });

export const updateSettingsSchema = z
  .object({
    systemName: z.string().trim().min(2, 'The name must be at least 2 characters').max(40).optional(),
    allowRegistration: z.boolean().optional(),
    maxSprintDays: z.number().int().min(1).max(90).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one setting to update' });

export const lookupQuerySchema = z.object({ email });

export const idsQuerySchema = z.object({
  ids: z
    .string()
    .min(1)
    .transform((s) => [...new Set(s.split(',').map((x) => x.trim()).filter(Boolean))])
    .pipe(z.array(z.string().uuid('Invalid id in ids')).min(1).max(100)),
});

export const auditLogQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  action: z.enum(auditActions).optional(),
  actorId: z.string().uuid('Invalid actorId').optional(),
});
