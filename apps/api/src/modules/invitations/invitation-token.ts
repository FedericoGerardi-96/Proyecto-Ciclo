import { createHash, randomBytes } from 'node:crypto';

/** Vigencia de un enlace de invitación (ADR-006). */
export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** 32 bytes en base64url, sin relleno. */
export const INVITATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export interface InvitationToken {
  /** Token en claro: se entrega una sola vez al propietario, nunca se persiste. */
  token: string;
  hash: Uint8Array<ArrayBuffer>;
}

export function newInvitationToken(): InvitationToken {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashInvitationToken(token) };
}

/** SHA-256 del token, como `Uint8Array` (tipo de las columnas `Bytes` en Prisma 7). */
export function hashInvitationToken(token: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(createHash('sha256').update(token, 'utf8').digest());
}

export function invitationExpiry(from: Date = new Date()): Date {
  return new Date(from.getTime() + INVITATION_TTL_MS);
}
