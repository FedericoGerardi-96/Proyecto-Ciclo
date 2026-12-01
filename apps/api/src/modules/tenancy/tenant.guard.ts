import {
  BadRequestException,
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { MembershipRole } from '../../generated/prisma/enums.js';
import { ScopedDb } from '../../prisma/scoped-db.js';
import { REQUIRE_TENANT_KEY, ROLES_KEY, SLUG_PATTERN, TENANT_HEADER } from './tenant-context.js';

/**
 * Resuelve y verifica la empresa activa en rutas marcadas con
 * `@RequireTenant()` o `@Roles()`. Corre después de `SessionAuthGuard`.
 *
 * - Sin header → 400 TENANT_REQUIRED.
 * - Empresa inexistente, sin membresía o membresía no activa → 404
 *   TENANT_NOT_FOUND (misma respuesta: no revela qué empresas existen).
 * - Empresa suspendida → 403 TENANT_SUSPENDED (solo para sus miembros).
 * - Rol no permitido → 403 FORBIDDEN_ROLE.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly db: ScopedDb,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const roles = this.reflector.getAllAndOverride<MembershipRole[] | undefined>(ROLES_KEY, targets);
    const requireTenant =
      roles !== undefined || this.reflector.getAllAndOverride<boolean>(REQUIRE_TENANT_KEY, targets) === true;
    if (!requireTenant) {
      return true;
    }

    const req = context.switchToHttp().getRequest<Request>();
    if (!req.session) {
      // Una ruta con empresa nunca puede ser @Public(): fallar cerrado.
      throw new ForbiddenException();
    }

    const slug = readTenantHeader(req);
    if (slug === undefined) {
      throw new BadRequestException({
        code: 'TENANT_REQUIRED',
        message: 'Falta indicar la empresa (header X-Tenant)',
      });
    }

    const { userId } = req.session;
    const membership = SLUG_PATTERN.test(slug)
      ? await this.db.forUser(userId, (tx) =>
          tx.tenantMembership.findFirst({
            where: { userId, status: 'ACTIVE', tenant: { slug } },
            select: { id: true, role: true, tenant: { select: { id: true, slug: true, status: true } } },
          }),
        )
      : null;

    if (!membership) {
      throw new NotFoundException({ code: 'TENANT_NOT_FOUND', message: 'Empresa no encontrada' });
    }
    if (membership.tenant.status !== 'ACTIVE') {
      throw new ForbiddenException({ code: 'TENANT_SUSPENDED', message: 'La empresa está suspendida' });
    }
    if (roles && !roles.includes(membership.role)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_ROLE',
        message: 'Tu rol en esta empresa no permite esta acción',
      });
    }

    req.tenant = {
      tenantId: membership.tenant.id,
      userId,
      slug: membership.tenant.slug,
      membershipId: membership.id,
      role: membership.role,
    };
    return true;
  }
}

function readTenantHeader(req: Request): string | undefined {
  const value = req.header(TENANT_HEADER)?.trim().toLowerCase();
  return value ? value : undefined;
}
