import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SESSION_POLICY, SESSION_TOKEN_PATTERN } from './session-policy.js';

export interface SessionMetadata {
  ipAddress?: string | undefined;
  userAgent?: string | undefined;
}

export interface CreatedSession {
  /** Token en claro: solo se entrega en la cookie, nunca se persiste. */
  token: string;
  expiresAt: Date;
}

export interface ValidSession {
  sessionId: string;
  userId: string;
}

type Db = PrismaService | Prisma.TransactionClient;

/** SHA-256 del token, como `Uint8Array` (tipo de las columnas `Bytes` en Prisma 7). */
export function hashSessionToken(token: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(createHash('sha256').update(token, 'utf8').digest());
}

@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Crea una sesión. Acepta un cliente de transacción para crearla junto con otros datos. */
  async create(userId: string, metadata: SessionMetadata, db: Db = this.prisma): Promise<CreatedSession> {
    const token = randomBytes(32).toString('base64url');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_POLICY.absoluteTtlMs);

    await db.session.create({
      data: {
        userId,
        tokenHash: hashSessionToken(token),
        createdAt: now,
        lastUsedAt: now,
        expiresAt,
        ipAddress: metadata.ipAddress?.slice(0, 45) ?? null,
        userAgent: metadata.userAgent?.slice(0, 255) ?? null,
      },
    });

    return { token, expiresAt };
  }

  /**
   * Devuelve la sesión si el token es válido y está vigente (vencimiento absoluto
   * y por inactividad). Las sesiones vencidas se eliminan al detectarlas.
   */
  async validate(token: string | undefined): Promise<ValidSession | null> {
    if (!token || !SESSION_TOKEN_PATTERN.test(token)) {
      return null;
    }

    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashSessionToken(token) },
      select: { id: true, userId: true, expiresAt: true, lastUsedAt: true },
    });
    if (!session) {
      return null;
    }

    const now = Date.now();
    const expired =
      session.expiresAt.getTime() <= now ||
      session.lastUsedAt.getTime() <= now - SESSION_POLICY.idleTimeoutMs;
    if (expired) {
      await this.prisma.session.deleteMany({ where: { id: session.id } });
      return null;
    }

    if (session.lastUsedAt.getTime() <= now - SESSION_POLICY.touchIntervalMs) {
      await this.prisma.session.updateMany({
        where: { id: session.id },
        data: { lastUsedAt: new Date(now) },
      });
    }

    return { sessionId: session.id, userId: session.userId };
  }

  /** Revoca la sesión de ese token, si existe. Idempotente. */
  async revoke(token: string | undefined): Promise<void> {
    if (!token || !SESSION_TOKEN_PATTERN.test(token)) {
      return;
    }
    await this.prisma.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
  }

  /** Limpieza oportunista de las sesiones vencidas de un usuario (al iniciar sesión). */
  async deleteExpiredForUser(userId: string): Promise<void> {
    const now = new Date();
    await this.prisma.session.deleteMany({
      where: {
        userId,
        OR: [
          { expiresAt: { lte: now } },
          { lastUsedAt: { lte: new Date(now.getTime() - SESSION_POLICY.idleTimeoutMs) } },
        ],
      },
    });
  }
}
