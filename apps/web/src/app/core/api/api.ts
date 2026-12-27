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
    /** Cambia con cada imagen; null = sin logo. La imagen: `GET /tenants/current/logo`. */
    logoVersion: string | null;
  };
}

export type MembershipStatus = 'ACTIVE' | 'DISABLED';

/** Respuesta de `GET /tenants/current/members`. */
export interface TenantMember {
  id: string;
  role: Role;
  status: MembershipStatus;
  user: { id: string; displayName: string; email: string };
}

/** Roles que se pueden invitar: la propiedad no se transfiere por invitación (ADR-006). */
export type InvitableRole = 'COORDINATOR' | 'TECHNICIAN';

/** Invitación pendiente: `GET /tenants/current/invitations`. */
export interface Invitation {
  id: string;
  email: string;
  role: InvitableRole;
  expiresAt: string;
  /** Venció sin aceptarse: hace falta un enlace nuevo. */
  expired: boolean;
  createdAt: string;
  invitedBy: { displayName: string };
}

/** Alta o enlace nuevo. El token se ve una sola vez (la API solo guarda su hash). */
export interface InvitationLink {
  invitation: Invitation;
  token: string;
}

/** `POST /invitations/preview`. */
export interface InvitationPreview {
  tenant: { name: string; slug: string; primaryColor: string; primaryContrastColor: string };
  email: string;
  role: InvitableRole;
  invitedBy: string;
  expiresAt: string;
  accountExists: boolean;
  signedInAsInvitee: boolean;
}

/** `POST /invitations/accept`: `/me` actualizado y la empresa a la que se sumó. */
export interface AcceptedInvitation extends Me {
  slug: string;
}

/** Enlace que se comparte: el token va en el fragmento, que no viaja a ningún servidor. */
export function invitationUrl(token: string, origin = globalThis.location?.origin ?? ''): string {
  return `${origin}/invitacion#${token}`;
}

/** Body de `PATCH /tenants/current/settings` (campo ausente = sin cambios; null borra). */
export interface UpdateTenantSettings {
  name?: string;
  primaryColor?: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
}

/** Body de `POST /auth/register`. */
export interface Registration {
  companyName: string;
  slug: string;
  ownerName: string;
  email: string;
  password: string;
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

/** Errores de validación por campo (422): `{ error: { details: { fields: { campo: [mensajes] } } } }`. */
export function apiFieldErrors(error: unknown): Record<string, string[]> {
  if (!(error instanceof HttpErrorResponse)) return {};
  const body = error.error as { error?: { details?: { fields?: unknown } } } | null;
  const fields = body?.error?.details?.fields;
  return fields && typeof fields === 'object' ? (fields as Record<string, string[]>) : {};
}
