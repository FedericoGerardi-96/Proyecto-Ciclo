import { Injectable } from '@nestjs/common';
import { pageArgs, type Page, type PageQueryDto } from '../../common/pagination.js';
import { searchTerms } from '../../common/search.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { isRecordNotFound } from '../../prisma/prisma-errors.js';
import { ScopedDb, type Tx } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import { customerNotFound } from './customer-errors.js';
import type {
  CreateCustomerDto,
  CustomerResponse,
  CustomerSummaryResponse,
  UpdateCustomerDto,
} from './dto/customers.dto.js';
import type { CreateSiteDto, SiteResponse } from './dto/sites.dto.js';
import { SITE_SELECT, toSiteResponse } from './site-select.js';

const CUSTOMER_SELECT = {
  id: true,
  type: true,
  displayName: true,
  contactName: true,
  contactPhone: true,
  contactEmail: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  sites: { select: SITE_SELECT, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.CustomerSelect;

/**
 * Clientes de la empresa activa (Hito 2, HU-02). Todo filtra por
 * `ctx.tenantId` y corre con el contexto RLS de la empresa (ADR-004).
 */
@Injectable()
export class CustomersService {
  constructor(private readonly db: ScopedDb) {}

  /** Listado paginado por nombre. La búsqueda mira nombre y contacto del cliente y las direcciones de sus sedes. */
  list(ctx: TenantContext, query: PageQueryDto): Promise<Page<CustomerSummaryResponse>> {
    const where: Prisma.CustomerWhereInput = {
      tenantId: ctx.tenantId,
      AND: searchTerms(query.search).map((term) => ({
        OR: [{ searchText: { contains: term } }, { sites: { some: { searchText: { contains: term } } } }],
      })),
    };

    return this.db.forTenant(ctx, async (tx) => {
      const total = await tx.customer.count({ where });
      const rows = await tx.customer.findMany({
        where,
        orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
        select: {
          id: true,
          type: true,
          displayName: true,
          contactName: true,
          contactPhone: true,
          contactEmail: true,
          sites: { select: { locality: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
        },
      });
      const items = rows.map(({ sites, ...customer }) => ({
        ...customer,
        siteCount: sites.length,
        localities: [...new Set(sites.map((site) => site.locality))],
      }));
      return { items, page: query.page, pageSize: query.pageSize, total };
    });
  }

  get(ctx: TenantContext, id: string): Promise<CustomerResponse> {
    return this.db.forTenant(ctx, (tx) => this.detail(tx, ctx.tenantId, id));
  }

  /** Alta del cliente y, si viene, de su primera sede: todo o nada. */
  create(ctx: TenantContext, dto: CreateCustomerDto): Promise<CustomerResponse> {
    const { site, ...customer } = dto;
    return this.db.forTenant(ctx, async (tx) => {
      const { id } = await tx.customer.create({ data: { ...customer, tenantId: ctx.tenantId }, select: { id: true } });
      if (site) {
        await tx.customerSite.create({ data: Object.assign({}, site, { tenantId: ctx.tenantId, customerId: id }) });
      }
      return this.detail(tx, ctx.tenantId, id);
    });
  }

  update(ctx: TenantContext, id: string, dto: UpdateCustomerDto): Promise<CustomerResponse> {
    return this.db.forTenant(ctx, async (tx) => {
      try {
        await tx.customer.update({ where: { tenantId_id: { tenantId: ctx.tenantId, id } }, data: dto });
      } catch (error) {
        throw isRecordNotFound(error) ? customerNotFound() : error;
      }
      return this.detail(tx, ctx.tenantId, id);
    });
  }

  addSite(ctx: TenantContext, customerId: string, dto: CreateSiteDto): Promise<SiteResponse> {
    return this.db.forTenant(ctx, async (tx) => {
      const customer = await tx.customer.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: customerId } },
        select: { id: true },
      });
      if (!customer) {
        throw customerNotFound();
      }
      const site = await tx.customerSite.create({
        data: Object.assign({}, dto, { tenantId: ctx.tenantId, customerId }),
        select: SITE_SELECT,
      });
      return toSiteResponse(site);
    });
  }

  private async detail(tx: Tx, tenantId: string, id: string): Promise<CustomerResponse> {
    const customer = await tx.customer.findUnique({ where: { tenantId_id: { tenantId, id } }, select: CUSTOMER_SELECT });
    if (!customer) {
      throw customerNotFound();
    }
    return { ...customer, sites: customer.sites.map(toSiteResponse) };
  }
}
