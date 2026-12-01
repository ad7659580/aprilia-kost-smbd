import dotenv from 'dotenv';
import { z } from 'zod';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Parser boolean yang aman untuk environment variable string.
 * Menghindari perilaku z.coerce.boolean() yang menganggap string "false" sebagai true.
 */
function booleanFromEnv(defaultValue: boolean) {
  return z.preprocess((val) => {
    if (val === undefined || val === null || val === '') {
      return defaultValue;
    }
    if (typeof val === 'boolean') {
      return val;
    }
    if (typeof val === 'string') {
      const normalized = val.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1' || normalized === 'yes') {
        return true;
      }
      if (normalized === 'false' || normalized === '0' || normalized === 'no') {
        return false;
      }
    }
    return val;
  }, z.boolean());
}

/**
 * Parser string opsional yang menganggap string kosong ("") sebagai undefined.
 */
function optionalNonEmptyString(defaultValue?: string) {
  return z.preprocess((val) => {
    if (val === undefined || val === null) {
      return defaultValue;
    }
    if (typeof val === 'string') {
      const trimmed = val.trim();
      return trimmed === '' ? defaultValue : trimmed;
    }
    return val;
  }, z.string().optional());
}

/**
 * Parser port opsional (integer 1-65535), menganggap string kosong ("") sebagai undefined.
 */
const optionalPortSchema = z.preprocess((val) => {
  if (val === undefined || val === null || val === '') {
    return undefined;
  }
  return Number(val);
}, z.number().int().min(1, 'DB_PORT minimal 1').max(65535, 'DB_PORT maksimal 65535').optional());

const baseSchema = z.object({
  // Server Configuration
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  TZ: z.string().trim().min(1).default('Asia/Jakarta'),

  // Database Authentication Mode
  DB_AUTH: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    z.enum(['windows', 'sql']).default('windows')
  ),

  // Database Server
  DB_HOST: z.string().trim().min(1, 'DB_HOST wajib diisi').default('.'),
  DB_INSTANCE: optionalNonEmptyString('MSSQLSERVER25'),
  DB_PORT: optionalPortSchema,
  DB_NAME: z.string().trim().min(1, 'DB_NAME wajib diisi').default('aprilia_kost_smbd'),
  // Database Encryption
  DB_ENCRYPT: booleanFromEnv(false),
  DB_TRUST_SERVER_CERTIFICATE: booleanFromEnv(true),

  // SQL Server Credentials (wajib hanya jika DB_AUTH=sql)
  DB_USER: optionalNonEmptyString(),
  DB_PASSWORD: optionalNonEmptyString(),

  // Database Pool & Timeout
  DB_CONNECTION_TIMEOUT: z.coerce.number().int().positive().default(15000),
  DB_REQUEST_TIMEOUT: z.coerce.number().int().positive().default(15000),
  DB_POOL_MIN: z.coerce.number().int().min(0).default(2),
  DB_POOL_MAX: z.coerce.number().int().min(1).default(10),

  // Security Credentials
  JWT_SECRET: z.string().min(32, 'JWT_SECRET minimal 32 karakter'),
  PIN_KEY: z.string().min(32, 'PIN_KEY minimal 32 karakter atau 64 karakter hex untuk AES-256-GCM'),
  PIN_KEY_LEGACY: optionalNonEmptyString(),

  // Storage Configuration
  STORAGE_PATH: z
    .string()
    .trim()
    .min(1)
    .default('../storage')
    .transform((val) =>
      path.isAbsolute(val) ? val : path.resolve(__dirname, '../..', val)
    ),
  MAX_FILE_SIZE_MB: z.coerce.number().positive().default(5)
});

const envSchema = baseSchema.superRefine((data, ctx) => {
  if (data.DB_AUTH === 'sql') {
    if (!data.DB_USER) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DB_USER'],
        message: 'DB_USER wajib diisi ketika DB_AUTH=sql'
      });
    }
    if (!data.DB_PASSWORD) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DB_PASSWORD'],
        message: 'DB_PASSWORD wajib diisi ketika DB_AUTH=sql'
      });
    }
  }

  if (data.DB_POOL_MIN > data.DB_POOL_MAX) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['DB_POOL_MIN'],
      message: 'DB_POOL_MIN tidak boleh lebih besar dari DB_POOL_MAX'
    });
  }
});

export type EnvConfig = z.infer<typeof baseSchema>;

let parsedEnv: EnvConfig;

try {
  parsedEnv = envSchema.parse(process.env);
} catch (error) {
  if (error instanceof z.ZodError) {
    console.error(
      'Konfigurasi environment tidak valid:',
      JSON.stringify(error.format(), null, 2)
    );
  }
  throw error;
}

export const env = parsedEnv;
