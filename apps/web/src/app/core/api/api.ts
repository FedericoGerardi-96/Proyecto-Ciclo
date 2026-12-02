import { HttpErrorResponse } from '@angular/common/http';

/** Prefijo de la API. En desarrollo el dev server lo reenvía a la API (proxy.conf.json). */
export const API = '/api/v1';

export type Role = 'OWNER' | 'COORDINATOR' | 'TECHNICIAN';

export interface Membership {
  id: string;
  role: Role;
  tenant: {
    id: string;
    name: string;
    slug: string;
    status: 'ACTIVE' | 'SUSPENDED';
    primaryColor: string;
    primaryContrastColor: string;
  };
}

/** Respuesta de `GET /me`, `POST /auth/login` y `POST /auth/register`. */
export interface Me {
  user: { id: string; email: string; displayName: string };
  memberships: Membership[];
}

export interface CurrentTenant {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  role: Role;
  settings: {
    primaryColor: string;
    primaryContrastColor: string;
    contactEmail: string | null;
    contactPhone: string | null;
  };
}

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: 'Propietario',
  COORDINATOR: 'Coordinador',
  TECHNICIAN: 'Técnico',
};

/** Código de error del formato único de la API: `{ error: { code, message } }`. */
export function apiErrorCode(error: unknown): string | undefined {
  if (!(error instanceof HttpErrorResponse)) return undefined;
  const body = error.error as { error?: { code?: unknown } } | null;
  return typeof body?.error?.code === 'string' ? body.error.code : undefined;
}

/**
 * Segundos de espera tras un 429. El rate limit de login usa el throttler
 * `auth`, que informa `Retry-After-auth`; se acepta también `Retry-After`.
 */
export function retryAfterSeconds(error: unknown, fallback = 60): number {
  if (!(error instanceof HttpErrorResponse)) return fallback;
  const raw = error.headers.get('Retry-After-auth') ?? error.headers.get('Retry-After');
  const seconds = raw === null ? NaN : Number(raw);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : fallback;
}
