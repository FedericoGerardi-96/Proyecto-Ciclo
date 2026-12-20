import { Injectable, NotFoundException } from '@nestjs/common';
import { ValidationFailedException } from '../../common/http-exception.filter.js';
import { dateToDb, todayIn } from '../../common/local-date.js';
import { pageArgs, type Page } from '../../common/pagination.js';
import { searchTerms } from '../../common/search.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { ScopedDb, type Tx } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import { orderNumberFromTerm } from './domain/work-order-number.js';
import type {
  EquipmentHistoryItemResponse,
  EquipmentHistoryQueryDto,
  WorkOrderListQueryDto,
  WorkOrderResponse,
  WorkOrderSummaryResponse,
} from './dto/work-orders.dto.js';
import {
  HISTORY_SELECT,
  loadDetail,
  SUMMARY_SELECT,
  toHistoryItem,
  toSummary,
} from './work-order-select.js';

/** Día actual en la zona horaria de la empresa. */
export async function tenantToday(tx: Tx, tenantId: string): Promise<string> {
  const { timezone } = await tx.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { timezone: true },
  });
  return todayIn(timezone);
}

/**
 * Consultas de órdenes para la oficina (Hito 3, incremento 2). Todo filtra por
 * `ctx.tenantId` y corre con el contexto RLS de la empresa (ADR-004).
 */
@Injectable()
export class WorkOrdersQueryService {
  constructor(private readonly db: ScopedDb) {}

  list(
    ctx: TenantContext,
    query: WorkOrderListQueryDto,
  ): Promise<Page<WorkOrderSummaryResponse>> {
    if (query.dateFrom && query.dateTo && query.dateTo < query.dateFrom) {
      throw new ValidationFailedException({
        dateTo: ['La fecha hasta no puede ser anterior a la fecha desde'],
      });
    }
    return this.db.forTenant(ctx, async (tx) => {
      const today = await tenantToday(tx, ctx.tenantId);
      const where = listWhere(ctx.tenantId, query, today);
      const total = await tx.workOrder.count({ where });
      const rows = await tx.workOrder.findMany({
        where,
        orderBy: ORDER_BY[query.sort],
        ...pageArgs(query),
        select: SUMMARY_SELECT,
      });
      return {
        items: rows.map((row) => toSummary(row, today)),
        page: query.page,
        pageSize: query.pageSize,
        total,
      };
    });
  }

  get(ctx: TenantContext, id: string): Promise<WorkOrderResponse> {
    return this.db.forTenant(ctx, async (tx) =>
      loadDetail(
        tx,
        {
          tenantId: ctx.tenantId,
          today: await tenantToday(tx, ctx.tenantId),
          actor: 'COORDINATION',
        },
        id,
      ),
    );
  }

  /** Todas las órdenes de un equipo, las más nuevas primero. */
  equipmentHistory(
    ctx: TenantContext,
    equipmentId: string,
    query: EquipmentHistoryQueryDto,
  ): Promise<Page<EquipmentHistoryItemResponse>> {
    const { tenantId } = ctx;
    return this.db.forTenant(ctx, async (tx) => {
      const equipment = await tx.equipment.findUnique({
        where: { tenantId_id: { tenantId, id: equipmentId } },
        select: { id: true },
      });
      if (!equipment) {
        throw new NotFoundException({
          code: 'EQUIPMENT_NOT_FOUND',
          message: 'Equipo no encontrado',
        });
      }
      const where = { tenantId, equipmentId };
      const total = await tx.workOrder.count({ where });
      const rows = await tx.workOrder.findMany({
        where,
        orderBy: [
          { scheduledDate: { sort: 'desc', nulls: 'first' } },
          { number: 'desc' },
        ],
        ...pageArgs(query),
        select: HISTORY_SELECT,
      });
      return {
        items: rows.map(toHistoryItem),
        page: query.page,
        pageSize: query.pageSize,
        total,
      };
    });
  }
}

const ORDER_BY: Record<
  WorkOrderListQueryDto['sort'],
  Prisma.WorkOrderOrderByWithRelationInput[]
> = {
  recent: [{ number: 'desc' }],
  // Agenda: por día; dentro del día, primero las que no tienen horario.
  schedule: [
    { scheduledDate: { sort: 'asc', nulls: 'last' } },
    { windowStart: { sort: 'asc', nulls: 'first' } },
    { number: 'asc' },
  ],
};

function listWhere(
  tenantId: string,
  query: WorkOrderListQueryDto,
  today: string,
): Prisma.WorkOrderWhereInput {
  const overdue: Prisma.WorkOrderWhereInput = {
    status: 'SCHEDULED',
    scheduledDate: { lt: dateToDb(today) },
  };
  return {
    tenantId,
    ...(query.status?.length ? { status: { in: query.status } } : {}),
    ...(query.assigneeId ? { assignedMembershipId: query.assigneeId } : {}),
    ...(query.unassigned === true ? { assignedMembershipId: null } : {}),
    ...(query.unassigned === false && !query.assigneeId
      ? { assignedMembershipId: { not: null } }
      : {}),
    ...(query.siteId ? { customerSiteId: query.siteId } : {}),
    ...(query.customerId ? { site: { customerId: query.customerId } } : {}),
    ...(query.equipmentId ? { equipmentId: query.equipmentId } : {}),
    ...(query.dateFrom || query.dateTo
      ? {
          scheduledDate: {
            ...(query.dateFrom ? { gte: dateToDb(query.dateFrom) } : {}),
            ...(query.dateTo ? { lte: dateToDb(query.dateTo) } : {}),
          },
        }
      : {}),
    AND: [
      ...(query.overdue === true ? [overdue] : []),
      ...(query.overdue === false ? [{ NOT: overdue }] : []),
      ...searchTerms(query.search).map(termWhere),
    ],
  };
}

/** Cada palabra: número de orden («42», «#0042»), cliente o dirección. */
function termWhere(term: string): Prisma.WorkOrderWhereInput {
  const number = orderNumberFromTerm(term);
  return {
    OR: [
      ...(number === null ? [] : [{ number }]),
      { site: { searchText: { contains: term } } },
      { site: { customer: { searchText: { contains: term } } } },
    ],
  };
}
