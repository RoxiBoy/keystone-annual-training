import { randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

const here = dirname(fileURLToPath(import.meta.url));

// Works for both `tsx src/index.ts` and `node dist/index.js`.
loadEnv({ path: resolve(here, '../../.env') });

export const DEFAULT_SITE_ID =
  'keystonehomecarellc.sharepoint.com,3d5d980b-40cf-4955-8664-8a0d89153cbb,aef283c7-2d68-4008-8c58-cc7d9f9596ea';

const booleanFromEnv = (defaultValue: boolean) =>
  z.preprocess((value) => {
    if (value === undefined || value === null || value === '') return defaultValue;
    if (typeof value === 'boolean') return value;
    return String(value).toLowerCase() === 'true' || String(value) === '1';
  }, z.boolean());

const optionalString = (defaultValue: string) =>
  z.preprocess(
    (value) => (value === undefined || value === null || value === '' ? undefined : value),
    z.string().default(defaultValue),
  );

const optionalNumber = (defaultValue: number) =>
  z.preprocess(
    (value) => (value === undefined || value === null || value === '' ? undefined : value),
    z.coerce.number().default(defaultValue),
  );

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: optionalNumber(3001),
  HOST: optionalString('127.0.0.1'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),

  ENTRA_TENANT_ID: z.string().uuid(),
  ENTRA_CLIENT_ID: z.string().uuid(),
  CLIENT_SECRET_VALUE: z.string().min(1),

  SITE_ID: optionalString(DEFAULT_SITE_ID),
  SHAREPOINT_HOSTNAME: optionalString('keystonehomecarellc.sharepoint.com'),
  SHAREPOINT_SITE_PATH: optionalString('/sites/KeystoneHomeCareOperations'),
  DOCUMENTS_LIST_ID: optionalString('832ef74b-57cc-4f6e-b373-2bbe602f1a86'),

  TRAINING_YEAR: optionalNumber(2026),
  TRACKER_LIST_NAME: optionalString('2026 Annual Training Tracker'),
  ROSTER_LIST_NAME: optionalString('Keystone Employee Compliance Tracker'),
  QUIZ_LIST_NAME: optionalString('Keystone DCW Quiz Questions'),
  QUIZ_ATTEMPTS_LIST_NAME: optionalString('AT Quiz Attempts'),
  QUIZ_ANSWERS_LIST_NAME: optionalString('AT Quiz Answers'),
  VIDEO_PROGRESS_LIST_NAME: optionalString('AT Video Progress'),
  AUDIT_LIST_NAME: optionalString('AT Audit'),
  VIDEO_FOLDER_PATH: optionalString('Annual Training Videos'),
  EMPLOYEE_FOLDER_ROOT: optionalString('Keystone Employees/Active Employees'),

  SESSION_SECRET: z.preprocess(
    (value) => (value === undefined || value === null || value === '' ? undefined : value),
    z.string().min(32).optional(),
  ),
  SESSION_COOKIE_NAME: optionalString('ks_session'),
  SESSION_TTL_HOURS: optionalNumber(8),
  ALLOWED_ORIGIN: optionalString('http://localhost:5173'),

  REQUIRE_ACCESS_CODE: booleanFromEnv(true),
  ALLOW_NAME_ONLY_LOGIN: booleanFromEnv(false),
  ALLOW_INSECURE_ADMIN: booleanFromEnv(true),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const missing = parsed.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  // Never print values, only field names and messages.
  console.error(`Invalid server configuration:\n${missing}`);
  throw new Error('Invalid server configuration');
}

const data = parsed.data;
const isProduction = data.NODE_ENV === 'production';

if (isProduction && !data.SESSION_SECRET) {
  throw new Error('SESSION_SECRET is required in production (32+ characters).');
}

if (!data.SESSION_SECRET) {
  console.warn(
    '[config] SESSION_SECRET is not set. Using an ephemeral development secret; sessions will not survive a restart.',
  );
}

export const env = {
  ...data,
  SESSION_SECRET: data.SESSION_SECRET ?? randomBytes(32).toString('hex'),
  IS_PRODUCTION: isProduction,
  SITE_URL: `https://${data.SHAREPOINT_HOSTNAME}${data.SHAREPOINT_SITE_PATH}`,
} as const;

export type Env = typeof env;
