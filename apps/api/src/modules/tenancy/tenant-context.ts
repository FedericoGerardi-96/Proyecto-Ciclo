import { createParamDecorator, type ExecutionContext, InternalServerErrorException, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { MembershipRole } from '../../generated/prisma/enums.js';

export const TENANT_HEADER = 'x-tenant';

/** Slug de empresa: mismo formato que el CHECK de la base (3 a 40, minúsculas, dígitos y guiones). */
export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
export const REQUIRE_TENANT_KEY = 'ciclo:requireTenant';
export const ROLES_KEY = 'ciclo:roles';

/**
 * Empresa sobre la que opera el request, ya verificada en el servidor (ADR-004).
 * Es el único origen válido de `tenantId` para consultas de negocio: nunca se
 * toma un tenant enviado por el cliente en el body, la query o la ruta.
 */
export interface TenantContext {
  tenantId: string;
  /** Usuario autenticado (también lo usan las políticas RLS). */
  userId: string;
  slug: string;
  membershipId: string;
  role: MembershipRole;
}

/**
 * La ruta opera dentro de una empresa: exige el header `X-Tenant` y una
 * membresía activa del usuario en esa empresa.
 */
export const RequireTenant = () => SetMetadata(REQUIRE_TENANT_KEY, true);

/**
 * Roles permitidos en la empresa activa (implica `@RequireTenant()`).
 * El rol se evalúa por empresa: la misma persona puede tener roles distintos.
 */
export const Roles = (...roles: [MembershipRole, ...MembershipRole[]]) => SetMetadata(ROLES_KEY, roles);

/** Inyecta el contexto de empresa verificado por `TenantGuard`. */
export const CurrentTenant = createParamDecorator((_: unknown, ctx: ExecutionContext): TenantContext => {
  const req = ctx.switchToHttp().getRequest<Request>();
  if (!req.tenant) {
    // Error de programación: la ruta no está marcada con @RequireTenant()/@Roles().
    // Falla cerrado en lugar de operar sin empresa.
    throw new InternalServerErrorException('Ruta sin contexto de empresa');
  }
  return req.tenant;
});

declare global {
  // oxlint-disable-next-line typescript/no-namespace -- forma oficial de extender Request en @types/express
  namespace Express {
    interface Request {
      /** Empresa activa verificada (la asigna `TenantGuard`). */
      tenant?: TenantContext;
    }
  }
}
