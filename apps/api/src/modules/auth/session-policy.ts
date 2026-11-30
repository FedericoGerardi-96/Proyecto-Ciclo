import type { CookieOptions } from 'express';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Política de sesiones (ADR-003). Cambiarla es una decisión de seguridad: documentarla. */
export const SESSION_POLICY = {
  /** Vencimiento absoluto desde el login. */
  absoluteTtlMs: 30 * DAY,
  /** Vencimiento por inactividad. */
  idleTimeoutMs: 7 * DAY,
  /** Frecuencia máxima con la que se escribe `last_used_at` (evita un UPDATE por request). */
  touchIntervalMs: 5 * MINUTE,
} as const;

/** Token opaco: 32 bytes aleatorios en base64url = 43 caracteres. */
export const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * En producción se usa el prefijo `__Host-`: el navegador solo acepta la cookie si
 * es Secure, Path=/ y sin Domain, lo que impide que un subdominio la pise.
 */
export function sessionCookieName(isProduction: boolean): string {
  return isProduction ? '__Host-ciclo_session' : 'ciclo_session';
}

export function sessionCookieOptions(isProduction: boolean, expires?: Date): CookieOptions {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: '/',
    ...(expires ? { expires } : {}),
  };
}

/** Nombre del esquema de seguridad de la cookie en OpenAPI. */
export const SESSION_COOKIE_DOC = 'session';
