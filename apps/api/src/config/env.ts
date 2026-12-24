import { z } from 'zod';

/**
 * Contrato de variables de entorno. Se valida una sola vez al iniciar:
 * si falta o es inválido un valor crítico, la API no arranca (falla temprano).
 */
const commaSeparatedOrigins = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
  )
  .pipe(z.array(z.url({ protocol: /^https?$/ })));

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    CORS_ORIGINS: commaSeparatedOrigins,
    LOG_FORMAT: z.enum(['pretty', 'json']).default('pretty'),
    /**
     * Cantidad de proxies confiables delante de la API (0 = ninguno). Define de
     * dónde sale la IP del cliente para el rate limiting: un valor mayor al real
     * permite falsificar la IP con X-Forwarded-For.
     */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    /** Intentos de login/registro permitidos por IP y por minuto. */
    AUTH_RATE_LIMIT_PER_MINUTE: z.coerce
      .number()
      .int()
      .min(1)
      .max(10_000)
      .default(10),
    /**
     * Dirección pública de la web, para armar los enlaces de los emails. Sale de
     * acá y nunca del header Host, que lo elige quien hace el pedido (ADR-007).
     */
    WEB_URL: z
      .url({ protocol: /^https?$/ })
      .transform((url) => url.replace(/\/+$/, ''))
      .optional(),
    /**
     * Solo desarrollo y tests: además de mostrarlos en la consola, agrega cada
     * email simulado a este archivo (un JSON por línea).
     */
    MAIL_OUTBOX_FILE: z.string().min(1).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    if (!env.WEB_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['WEB_URL'],
        message: 'Es obligatoria en producción',
      });
    }
    if (env.MAIL_OUTBOX_FILE) {
      ctx.addIssue({
        code: 'custom',
        path: ['MAIL_OUTBOX_FILE'],
        message: 'Es solo para desarrollo y tests: guarda enlaces secretos',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Usado por ConfigModule: devuelve el entorno tipado o lanza con un mensaje legible. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    // Solo nombres de variables y motivos: nunca valores (podrían ser secretos).
    const issues = result.error.issues
      .map(
        (issue) => `  - ${issue.path.join('.') || '(raíz)'}: ${issue.message}`,
      )
      .join('\n');
    throw new Error(`Configuración de entorno inválida:\n${issues}`);
  }
  return result.data;
}
