import 'dotenv/config';
import { z } from 'zod';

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
  // Optional. Without it events are only logged (no broker needed for local development).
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
