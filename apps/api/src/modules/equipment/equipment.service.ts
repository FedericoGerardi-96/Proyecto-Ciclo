import { Injectable, NotFoundException } from '@nestjs/common';
import { ValidationFailedException } from '../../common/http-exception.filter.js';
import { pageArgs, type Page } from '../../common/pagination.js';
import { searchTerms } from '../../common/search.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { isRecordNotFound } from '../../prisma/prisma-errors.js';
import { ScopedDb, type Tx } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import type {
  CapacityDto,
  CreateEquipmentDto,
  EquipmentListQueryDto,
  EquipmentResponse,
  EquipmentSummaryResponse,
  UpdateEquipmentDto,
} from './dto/equipment.dto.js';

const SUMMARY_SELECT = {
  id: true,
  type: true,
  brand: true,
  model: true,
  serialNumber: true,
  capacityValue: true,
  capacityUnit: true,
  location: true,
  site: {
    select: {
      id: true,
      name: true,
      streetAddress: true,
      addressDetails: true,
      locality: true,
      customer: { select: { id: true, displayName: true } },
    },
  },
} satisfies Prisma.EquipmentSelect;

const DETAIL_SELECT = { ...SUMMARY_SELECT, notes: true, createdAt: true, updatedAt: true } satisfies Prisma.EquipmentSelect;

type SummaryRow = Prisma.EquipmentGetPayload<{ select: typeof SUMMARY_SELECT }>;

function toSummary<T extends SummaryRow>({ capacityValue, capacityUnit, ...equipment }: T) {
  const capacity = capacityValue !== null && capacityUnit !== null ? { value: capacityValue.toNumber(), unit: capacityUnit } : null;
  return { ...equipment, capacity };
}

/** `undefined` = sin cambios; `null` = sin capacidad. Valor y unidad viajan juntos (CHECK en la base). */
function capacityData(capacity: CapacityDto | null | undefined) {
  if (capacity === undefined) {
    return {};
  }
  return { capacityValue: capacity?.value ?? null, capacityUnit: capacity?.unit ?? null };
}

const equipmentNotFound = () =>
  new NotFoundException({ code: 'EQUIPMENT_NOT_FOUND', message: 'Equipo no encontrado' });

/**
 * Equipos de la empresa activa (Hito 2, HU-02). Todo filtra por
 * `ctx.tenantId` y corre con el contexto RLS de la empresa (ADR-004); además
 * la FK compuesta impide asociar un equipo a una sede de otra empresa.
 */
@Injectable()
export class EquipmentService {
  constructor(private readonly db: ScopedDb) {}

  /** Más recientes primero. La búsqueda mira el equipo, su sede y su cliente. */
  list(ctx: TenantContext, query: EquipmentListQueryDto): Promise<Page<EquipmentSummaryResponse>> {
    const where: Prisma.EquipmentWhereInput = {
      tenantId: ctx.tenantId,
      ...(query.siteId ? { customerSiteId: query.siteId } : {}),
      ...(query.customerId ? { site: { customerId: query.customerId } } : {}),
      ...(query.type ? { type: query.type } : {}),
      AND: searchTerms(query.search).map((term) => ({
        OR: [
          { searchText: { contains: term } },
          { site: { searchText: { contains: term } } },
          { site: { customer: { searchText: { contains: term } } } },
        ],
      })),
    };

    return this.db.forTenant(ctx, async (tx) => {
      const total = await tx.equipment.count({ where });
      const rows = await tx.equipment.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...pageArgs(query),
        select: SUMMARY_SELECT,
      });
      return { items: rows.map(toSummary), page: query.page, pageSize: query.pageSize, total };
    });
  }

  get(ctx: TenantContext, id: string): Promise<EquipmentResponse> {
    return this.db.forTenant(ctx, (tx) => this.detail(tx, ctx.tenantId, id));
  }

  create(ctx: TenantContext, dto: CreateEquipmentDto): Promise<EquipmentResponse> {
    const { capacity, ...equipment } = dto;
    return this.db.forTenant(ctx, async (tx) => {
      await this.assertSiteExists(tx, ctx.tenantId, dto.customerSiteId);
      const { id } = await tx.equipment.create({
        data: { ...equipment, ...capacityData(capacity), tenantId: ctx.tenantId },
        select: { id: true },
      });
      return this.detail(tx, ctx.tenantId, id);
    });
  }

  update(ctx: TenantContext, id: string, dto: UpdateEquipmentDto): Promise<EquipmentResponse> {
    const { capacity, ...equipment } = dto;
    return this.db.forTenant(ctx, async (tx) => {
      if (dto.customerSiteId !== undefined) {
        await this.assertSiteExists(tx, ctx.tenantId, dto.customerSiteId);
      }
      try {
        await tx.equipment.update({
          where: { tenantId_id: { tenantId: ctx.tenantId, id } },
          data: { ...equipment, ...capacityData(capacity) },
        });
      } catch (error) {
        throw isRecordNotFound(error) ? equipmentNotFound() : error;
      }
      return this.detail(tx, ctx.tenantId, id);
    });
  }

  /** Una sede inexistente o de otra empresa es un dato inválido del body (misma respuesta en ambos casos). */
  private async assertSiteExists(tx: Tx, tenantId: string, siteId: string): Promise<void> {
    const site = await tx.customerSite.findUnique({ where: { tenantId_id: { tenantId, id: siteId } }, select: { id: true } });
    if (!site) {
      throw new ValidationFailedException({ customerSiteId: ['La sede no existe'] });
    }
  }

  private async detail(tx: Tx, tenantId: string, id: string): Promise<EquipmentResponse> {
    const equipment = await tx.equipment.findUnique({ where: { tenantId_id: { tenantId, id } }, select: DETAIL_SELECT });
    if (!equipment) {
      throw equipmentNotFound();
    }
    return toSummary(equipment);
  }
}
