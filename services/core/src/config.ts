import { databaseUrlFromEnv } from '@freepotato/server-kit';
import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().default(3000),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.string().default('info'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  S3_ENDPOINT: z.string().default('http://localhost:8333'),
  S3_REGION: z.string().default('us-east-1'),
  S3_ACCESS_KEY: z.string().default('freepotato'),
  S3_SECRET_KEY: z.string().default('freepotato-secret'),
  S3_BUCKET: z.string().default('media'),
  NODE_ENV: z.string().default('development'),
  /** Password of the admin panel; empty disables it. */
  ADMIN_PASSWORD: z.string().optional(),
});

const env = EnvSchema.parse(process.env);
const production = env.NODE_ENV === 'production';

/** In development an unset password falls back to "admin"; in production it disables the panel. */
const adminPassword = env.ADMIN_PASSWORD ?? (production ? '' : 'admin');

export const config = {
  port: env.PORT,
  host: env.HOST,
  logLevel: env.LOG_LEVEL,
  databaseUrl: databaseUrlFromEnv(),
  redisUrl: env.REDIS_URL,
  s3: {
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    accessKeyId: env.S3_ACCESS_KEY,
    secretAccessKey: env.S3_SECRET_KEY,
    bucket: env.S3_BUCKET,
  },
  admin: {
    password: adminPassword,
    usingDevDefault: env.ADMIN_PASSWORD === undefined && adminPassword !== '',
  },
} as const;
