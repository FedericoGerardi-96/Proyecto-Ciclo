import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from './prisma.service.js';

export type Tx = Prisma.TransactionClient;

/** Contexto que ven las políticas RLS (ADR-004, capa 3). */
export interface DbScope {
  tenantId?: string | undefined;
  userId?: string | undefined;
  /** SHA-256 (hex) del token de una invitación: deja leer solo esa fila (ADR-006). */
  invitationTokenHash?: string | undefined;
}

/**
 * Fija el contexto RLS de la transacción en curso. `set_config(..., true)` es
 * local a la transacción: al terminar se descarta, así que la conexión vuelve
 * al pool sin contexto. Los valores viajan como parámetros, nunca interpolados.
 */
export async function applyScope(tx: Tx, scope: DbScope): Promise<void> {
  await tx.$executeRaw`SELECT set_config('app.tenant_id', ${scope.tenantId ?? ''}, true),
                              set_config('app.user_id', ${scope.userId ?? ''}, true),
                              set_config('app.invitation_token_hash', ${scope.invitationTokenHash ?? ''}, true)`;
}

/**
 * Acceso a las tablas con RLS. Cada operación corre en una transacción con el
 * contexto ya fijado; fuera de ella las políticas no devuelven filas.
 *
 * Los servicios de negocio usan `forTenant` con el `TenantContext` verificado
 * por `TenantGuard`: aunque una consulta olvide filtrar por `tenantId`, la
 * base no le muestra datos de otra empresa.
 */
@Injectable()
export class ScopedDb {
  constructor(private readonly prisma: PrismaService) {}

  /** Empresa activa (y su usuario). Uso normal de las rutas de negocio. */
  forTenant<T>(ctx: { tenantId: string; userId: string }, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.transaction({ tenantId: ctx.tenantId, userId: ctx.userId }, fn);
  }

  /** Solo usuario: sus membresías y las empresas a las que pertenece (p. ej. /me). */
  forUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.transaction({ userId }, fn);
  }

  /** Contexto arbitrario; `fn` puede cambiarlo con `applyScope` (p. ej. el registro). */
  transaction<T>(scope: DbScope, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await applyScope(tx, scope);
      return fn(tx);
    });
  }
}
