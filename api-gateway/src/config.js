import 'dotenv/config';
import { z } from 'zod';

const url = (def) =>
  z
    .string()
    .url()
    .default(def)
    .transform((v) => v.replace(/\/+$/, ''));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 characters'),
  JWT_ISSUER: z.string().default('mini-jira-identity'),
  IDENTITY_SERVICE_URL: url('http://localhost:4001'),
  PROJECT_SERVICE_URL: url('http://localhost:4002'),
  ISSUE_SERVICE_URL: url('http://localhost:4003'),
  NOTIFICATION_SERVICE_URL: url('http://localhost:4004'),
  CORS_ORIGIN: z.string().default('*'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  PROXY_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  GLOBAL_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(300),
  USER_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(600),
});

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
  corsOrigin: c.CORS_ORIGIN === '*' ? '*' : c.CORS_ORIGIN.split(',').map((s) => s.trim()),
  services: {
    identity: { url: c.IDENTITY_SERVICE_URL },
    project: { url: c.PROJECT_SERVICE_URL },
    issue: { url: c.ISSUE_SERVICE_URL },
    notification: { url: c.NOTIFICATION_SERVICE_URL },
  },
};
