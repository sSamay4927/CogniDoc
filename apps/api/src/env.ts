import { z } from 'zod';
import * as dotenv from 'dotenv';
import { resolve } from 'path';

// Note: since this is a monorepo, .env is in the root
dotenv.config({ path: resolve(process.cwd(), '../../.env') });

const envSchema = z.object({
  PORT: z.string().default('3001'),
  DATABASE_URL: z.string(),
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.string().default('6379'),
  JWT_SECRET: z.string(),
  JWT_EXPIRES_IN: z.string().default('15m'),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  STORAGE_TYPE: z.enum(['local', 's3']).default('local'),
  LOCAL_UPLOAD_DIR: z.string().default('./uploads'),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string(),
});

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error('❌ Invalid environment variables:', _env.error.format());
  process.exit(1);
}

export const env = _env.data;
