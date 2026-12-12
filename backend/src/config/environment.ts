import { z } from 'zod';

const segment = z.string().regex(/^[\w-]+$/);
const env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  API_PREFIX: segment.default('api'),
  API_VERSION: segment.default('v1'),
  DATABASE_URL: z
    .string()
    .url()
    .regex(/^postgres(ql)?:\/\//),
  JWT_SECRET: z.string().trim().min(32),
  JWT_REFRESH_SECRET: z.string().trim().min(32),
  JWT_EXPIRES_IN: z
    .string()
    .regex(/^([1-9]|[1-5]\d|60)m$/)
    .default('15m'),
  JWT_REFRESH_EXPIRES_IN: z
    .string()
    .regex(/^([1-9]|[12]\d|30)d$/)
    .default('7d'),
  CORS_ORIGINS: z.string().transform((value) => value.split(',').map((v) => v.trim())),
  SWAGGER_ENABLED: z.enum(['true', 'false']).default('false'),
});
export function validateEnvironment(input: Record<string, unknown>) {
  const result = env.safeParse(input);
  if (!result.success)
    throw new Error(
      'Invalid settings: ' + result.error.issues.map((issue) => issue.path.join('.')).join(', '),
    );
  const settings = result.data;
  if (settings.JWT_SECRET === settings.JWT_REFRESH_SECRET) throw new Error('Signing keys must differ');
  for (const origin of settings.CORS_ORIGINS) {
    if (
      !URL.canParse(origin) ||
      !/^https?:\/\//.test(origin) ||
      new URL(origin).origin !== origin ||
      (settings.NODE_ENV === 'production' && !origin.startsWith('https://'))
    )
      throw new Error('Invalid CORS_ORIGINS');
  }
  return settings;
}
