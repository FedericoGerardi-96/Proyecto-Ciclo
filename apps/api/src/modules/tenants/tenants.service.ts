import { Injectable } from '@nestjs/common';
import { ScopedDb } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import { contrastTextColor, DEFAULT_PRIMARY_COLOR } from './brand-color.js';
import type {
  CurrentTenantResponse,
  TenantMemberResponse,
  UpdateTenantSettingsDto,
} from './dto/tenants.dto.js';

/**
 * Todas las operaciones reciben el `TenantContext` verificado y filtran por
 * `ctx.tenantId`: no existe ningún método que acepte un tenant del cliente.
 * Además corren con el contexto RLS de la empresa (`ScopedDb.forTenant`).
 */
@Injectable()
export class TenantsService {
  constructor(private readonly db: ScopedDb) {}

  async current(ctx: TenantContext): Promise<CurrentTenantResponse> {
    const tenant = await this.db.forTenant(ctx, (tx) =>
      tx.tenant.findUniqueOrThrow({
        where: { id: ctx.tenantId },
        select: {
          id: true,
          name: true,
          slug: true,
          timezone: true,
          settings: { select: { primaryColor: true, contactEmail: true, contactPhone: true } },
        },
      }),
    );

    // Toda empresa se crea con settings (registro atómico); si faltara, es una inconsistencia.
    const settings = tenant.settings ?? { primaryColor: DEFAULT_PRIMARY_COLOR, contactEmail: null, contactPhone: null };

    return {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      timezone: tenant.timezone,
      role: ctx.role,
      settings: { ...settings, primaryContrastColor: contrastTextColor(settings.primaryColor) },
    };
  }

  /** Actualiza nombre y configuración de marca en una sola transacción. */
  async updateSettings(ctx: TenantContext, dto: UpdateTenantSettingsDto): Promise<CurrentTenantResponse> {
    const settingsData = {
      ...(dto.primaryColor !== undefined ? { primaryColor: dto.primaryColor.toUpperCase() } : {}),
      ...(dto.contactEmail !== undefined ? { contactEmail: dto.contactEmail?.toLowerCase() ?? null } : {}),
      ...(dto.contactPhone !== undefined ? { contactPhone: dto.contactPhone } : {}),
    };

    await this.db.forTenant(ctx, async (tx) => {
      if (dto.name !== undefined) {
        await tx.tenant.update({ where: { id: ctx.tenantId }, data: { name: dto.name } });
      }
      if (Object.keys(settingsData).length > 0) {
        await tx.tenantSettings.upsert({
          where: { tenantId: ctx.tenantId },
          create: { tenantId: ctx.tenantId, ...settingsData },
          update: settingsData,
        });
      }
    });

    return this.current(ctx);
  }

  /** Miembros de la empresa activa (incluye invitados y deshabilitados, para administrarlos). */
  members(ctx: TenantContext): Promise<TenantMemberResponse[]> {
    return this.db.forTenant(ctx, (tx) =>
      tx.tenantMembership.findMany({
        where: { tenantId: ctx.tenantId },
        orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          role: true,
          status: true,
          user: { select: { id: true, displayName: true, email: true } },
        },
      }),
    );
  }
}
