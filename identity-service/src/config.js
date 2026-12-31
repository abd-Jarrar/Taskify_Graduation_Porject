import 'dotenv/config';
import path from 'node:path';
import { z } from 'zod';

const bool = z
  .enum(['true', 'false'])
  .default('true')
  .transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4001),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:4001'),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 characters'),
  JWT_ISSUER: z.string().default('mini-jira-identity'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  INTERNAL_API_KEY: z.string().min(16, 'must be at least 16 characters'),
  REGISTER_RATE_LIMIT_PER_HOUR: z.coerce.number().int().positive().default(10),
  INTERNAL_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(6000),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  TRUST_PROXY: z.coerce.number().int().min(0).default(1), // proxies in front: the gateway
  CORS_ORIGIN: z.string().default('*'),
  UPLOAD_DIR: z.string().default('uploads'),
  AUTO_MIGRATE: bool,
  // Only used without RABBITMQ_URL: events are then sent to these services directly.
  PROJECT_SERVICE_URL: z.string().url().default('http://localhost:4002').transform((v) => v.replace(/\/+$/, '')),
  ISSUE_SERVICE_URL: z.string().url().default('http://localhost:4003').transform((v) => v.replace(/\/+$/, '')),
  NOTIFICATION_SERVICE_URL: z.string().url().default('http://localhost:4004').transform((v) => v.replace(/\/+$/, '')),
  // Optional. Without it events go straight to the consuming services over HTTP.
  RABBITMQ_URL: z.string().regex(/^amqps?:\/\//, 'must start with amqp:// or amqps://').or(z.literal('')).optional().transform((v) => v || undefined),
  ADMIN_NAME: z.string().default('System Admin'),
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
});

// Treat empty strings (e.g. "ADMIN_EMAIL=") as "not set".
const env = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''));
const parsed = schema.safeParse(env);

if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) {
    console.error(` - ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

const c = parsed.data;

export const config = {
  ...c,
  uploadDir: path.resolve(c.UPLOAD_DIR),
  corsOrigin: c.CORS_ORIGIN === '*' ? '*' : c.CORS_ORIGIN.split(',').map((s) => s.trim()),
};
