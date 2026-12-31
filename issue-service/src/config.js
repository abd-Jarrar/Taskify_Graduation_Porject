import 'dotenv/config';
import { z } from 'zod';
import { isTimeZone } from './domain/reminderRules.js';

const bool = z.enum(['true', 'false']).default('true').transform((v) => v === 'true');
const url = (def) =>
  z
    .string()
    .url()
    .default(def)
    .transform((v) => v.replace(/\/+$/, ''));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4003),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 characters'),
  JWT_ISSUER: z.string().default('mini-jira-identity'),
  INTERNAL_API_KEY: z.string().min(16, 'must be at least 16 characters'),
  IDENTITY_SERVICE_URL: url('http://localhost:4001'),
  PROJECT_SERVICE_URL: url('http://localhost:4002'),
  SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(3000),
  MEMBERSHIP_CACHE_TTL_SECONDS: z.coerce.number().int().min(0).max(600).default(30),
  AUTO_MIGRATE: bool,
  // Due date reminders ("due tomorrow", "overdue"). The day changes at midnight of this time zone.
  REMINDERS_ENABLED: bool,
  REMINDER_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(1440).default(5),
  REMINDER_TIME_ZONE: z.string().default('UTC').refine(isTimeZone, 'must be a time zone name such as Asia/Hebron'),
  // Only used without RABBITMQ_URL: events are then sent to these services directly.
  NOTIFICATION_SERVICE_URL: z.string().url().default('http://localhost:4004').transform((v) => v.replace(/\/+$/, '')),
  // Optional. Without it events go straight to the consuming services over HTTP.
  RABBITMQ_URL: z.string().regex(/^amqps?:\/\//, 'must start with amqp:// or amqps://').or(z.literal('')).optional().transform((v) => v || undefined),
});

const env = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''));
const parsed = schema.safeParse(env);

if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) console.error(` - ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

export const config = parsed.data;
