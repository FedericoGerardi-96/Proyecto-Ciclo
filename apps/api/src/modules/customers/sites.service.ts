import { Injectable } from '@nestjs/common';
import { isRecordNotFound } from '../../prisma/prisma-errors.js';
import { ScopedDb, type Tx } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import { siteNotFound } from './customer-errors.js';
import type { SiteDetailResponse, UpdateSiteDto } from './dto/sites.dto.js';
import { SITE_SELECT, toSiteResponse } from './site-select.js';

/** Sedes de la empresa activa. El alta es por cliente (`POST /customers/:id/sites`). */
@Injectable()
export class SitesService {
  constructor(private readonly db: ScopedDb) {}

  get(ctx: TenantContext, id: string): Promise<SiteDetailResponse> {
    return this.db.forTenant(ctx, (tx) => this.detail(tx, ctx.tenantId, id));
  }

  update(ctx: TenantContext, id: string, dto: UpdateSiteDto): Promise<SiteDetailResponse> {
    return this.db.forTenant(ctx, async (tx) => {
      try {
        await tx.customerSite.update({ where: { tenantId_id: { tenantId: ctx.tenantId, id } }, data: dto });
      } catch (error) {
        throw isRecordNotFound(error) ? siteNotFound() : error;
      }
      return this.detail(tx, ctx.tenantId, id);
    });
  }

  private async detail(tx: Tx, tenantId: string, id: string): Promise<SiteDetailResponse> {
    const site = await tx.customerSite.findUnique({
      where: { tenantId_id: { tenantId, id } },
      select: { ...SITE_SELECT, customer: { select: { id: true, type: true, displayName: true } } },
    });
    if (!site) {
      throw siteNotFound();
    }
    const { customer, ...rest } = site;
    return Object.assign(toSiteResponse(rest), { customer });
  }
}
