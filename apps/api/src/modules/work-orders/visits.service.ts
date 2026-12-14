import { Injectable } from '@nestjs/common';
import { pageArgs, type Page } from '../../common/pagination.js';
import { ScopedDb, type Tx } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import { isFinal, type TransitionActor } from './domain/work-order-status.js';
import type {
  SiteEquipmentResponse,
  VisitHistoryQueryDto,
  VisitListResponse,
  VisitResponse,
  VisitSummaryResponse,
} from './dto/visits.dto.js';
import type {
  ChecklistItemResponse,
  LinkEquipmentDto,
  TransitionWorkOrderDto,
  UpdateChecklistItemDto,
  WorkReportDto,
  WorkReportResponse,
} from './dto/work-orders.dto.js';
import { ownVisitWhere } from './work-order-change.js';
import {
  workOrderClosed,
  workOrderHasEquipment,
  workOrderNotFound,
} from './work-order-errors.js';
import {
  linkEquipment,
  saveWorkReport,
  transitionOrder,
  updateChecklistItem,
} from './work-order-progress.js';
import { EQUIPMENT_SELECT } from './work-order-select.js';
import { tenantToday } from './work-orders-query.service.js';
import {
  loadVisit,
  OPEN_VISIT_STATUSES,
  toVisitSummary,
  VISIT_SELECT,
} from './visit-select.js';

/**
 * «Mis visitas» (Hito 3, incremento 3): las órdenes asignadas a quien
 * consulta, sea técnico, coordinador o propietario (en una empresa chica el
 * dueño también sale a la calle). Acá todos actúan como quien hace la visita:
 * pueden empezar, pausar, pedir aprobación y finalizar, pero no cancelar,
 * reagendar ni reasignar. Una orden de otra persona responde 404, igual que
 * una inexistente o de otra empresa.
 */
const ACTOR: TransitionActor = 'ASSIGNED_TECHNICIAN';

@Injectable()
export class VisitsService {
  constructor(private readonly db: ScopedDb) {}

  /** Las abiertas, por día y horario (las «sin horario», primero en su día). */
  list(ctx: TenantContext): Promise<VisitListResponse> {
    return this.db.forTenant(ctx, async (tx) => {
      const today = await tenantToday(tx, ctx.tenantId);
      const rows = await tx.workOrder.findMany({
        where: {
          tenantId: ctx.tenantId,
          ...ownVisitWhere(ctx),
          status: { in: [...OPEN_VISIT_STATUSES] },
        },
        orderBy: [
          { scheduledDate: 'asc' },
          { windowStart: { sort: 'asc', nulls: 'first' } },
          { number: 'asc' },
        ],
        select: VISIT_SELECT,
      });
      return { today, items: rows.map((row) => toVisitSummary(row, today)) };
    });
  }

  /** Finalizadas y canceladas que siguen a su nombre (decisión 5). */
  history(
    ctx: TenantContext,
    query: VisitHistoryQueryDto,
  ): Promise<Page<VisitSummaryResponse>> {
    return this.db.forTenant(ctx, async (tx) => {
      const today = await tenantToday(tx, ctx.tenantId);
      const where = {
        tenantId: ctx.tenantId,
        ...ownVisitWhere(ctx),
        status: { in: ['COMPLETED' as const, 'CANCELLED' as const] },
      };
      const total = await tx.workOrder.count({ where });
      const rows = await tx.workOrder.findMany({
        where,
        orderBy: [
          { scheduledDate: 'desc' },
          { windowStart: { sort: 'desc', nulls: 'last' } },
          { number: 'desc' },
        ],
        ...pageArgs(query),
        select: VISIT_SELECT,
      });
      return {
        items: rows.map((row) => toVisitSummary(row, today)),
        page: query.page,
        pageSize: query.pageSize,
        total,
      };
    });
  }

  get(ctx: TenantContext, id: string): Promise<VisitResponse> {
    return this.db.forTenant(ctx, (tx) => this.detail(tx, ctx, id));
  }

  /**
   * Equipos de la sede, solo para identificar el de una visita «por
   * identificar»: el técnico no navega los datos del cliente.
   */
  siteEquipment(
    ctx: TenantContext,
    id: string,
  ): Promise<SiteEquipmentResponse[]> {
    return this.db.forTenant(ctx, async (tx) => {
      const order = await tx.workOrder.findFirst({
        where: { tenantId: ctx.tenantId, id, ...ownVisitWhere(ctx) },
        select: { status: true, equipmentId: true, customerSiteId: true },
      });
      if (!order) throw workOrderNotFound();
      if (isFinal(order.status)) throw workOrderClosed();
      if (order.equipmentId) throw workOrderHasEquipment();
      return tx.equipment.findMany({
        where: { tenantId: ctx.tenantId, customerSiteId: order.customerSiteId },
        orderBy: [{ location: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
        select: { ...EQUIPMENT_SELECT, serialNumber: true },
      });
    });
  }

  transition(
    ctx: TenantContext,
    id: string,
    dto: TransitionWorkOrderDto,
  ): Promise<VisitResponse> {
    return this.db.forTenant(ctx, async (tx) => {
      await transitionOrder(tx, ctx, id, ACTOR, dto);
      return this.detail(tx, ctx, id);
    });
  }

  linkEquipment(
    ctx: TenantContext,
    id: string,
    dto: LinkEquipmentDto,
  ): Promise<VisitResponse> {
    return this.db.forTenant(ctx, async (tx) => {
      await linkEquipment(tx, ctx, id, ACTOR, dto);
      return this.detail(tx, ctx, id);
    });
  }

  updateChecklistItem(
    ctx: TenantContext,
    id: string,
    itemId: string,
    dto: UpdateChecklistItemDto,
  ): Promise<ChecklistItemResponse> {
    return this.db.forTenant(ctx, (tx) =>
      updateChecklistItem(tx, ctx, id, itemId, ACTOR, dto),
    );
  }

  saveReport(
    ctx: TenantContext,
    id: string,
    dto: WorkReportDto,
  ): Promise<WorkReportResponse> {
    return this.db.forTenant(ctx, (tx) =>
      saveWorkReport(tx, ctx, id, ACTOR, dto),
    );
  }

  private async detail(
    tx: Tx,
    ctx: TenantContext,
    id: string,
  ): Promise<VisitResponse> {
    return loadVisit(tx, ctx, await tenantToday(tx, ctx.tenantId), id);
  }
}
