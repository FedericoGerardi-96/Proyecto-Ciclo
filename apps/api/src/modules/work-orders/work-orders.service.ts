import { Injectable } from '@nestjs/common';
import type { WorkOrderStatus } from '../../generated/prisma/enums.js';
import { ScopedDb, type Tx } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import { checklistFor } from './domain/checklist-templates.js';
import { nextWorkOrderNumber } from './domain/work-order-number.js';
import { isFinal, type TransitionActor } from './domain/work-order-status.js';
import type {
  ChecklistItemResponse,
  CreateWorkOrderDto,
  ScheduleWorkOrderDto,
  TransitionWorkOrderDto,
  UpdateChecklistItemDto,
  UpdateWorkOrderDto,
  WorkOrderResponse,
  WorkReportDto,
  WorkReportResponse,
} from './dto/work-orders.dto.js';
import {
  addEvents,
  agendaEvents,
  assertTransition,
  changes,
  changeWorkOrder,
  type ChangeResult,
  type ChangeRow,
  currentAssignee,
  scheduleData,
  statusEvent,
} from './work-order-change.js';
import {
  transitionException,
  workOrderClosed,
  workOrderStarted,
} from './work-order-errors.js';
import {
  saveWorkReport,
  transitionOrder,
  updateChecklistItem,
} from './work-order-progress.js';
import {
  assertSite,
  findAssignee,
  findEquipment,
} from './work-order-references.js';
import { loadDetail } from './work-order-select.js';
import { tenantToday } from './work-orders-query.service.js';

const ACTOR: TransitionActor = 'COORDINATION';

/**
 * Cambios sobre las órdenes, para la oficina (Hito 3, incremento 2).
 *
 * Todo cambio corre en una transacción que bloquea la orden, compara la
 * `version` que la persona tenía en pantalla (409 si otra la cambió), la
 * incrementa y agrega los eventos del historial: o queda todo, o nada.
 */
@Injectable()
export class WorkOrdersService {
  constructor(private readonly db: ScopedDb) {}

  /** Con fecha y técnico nace agendada; si falta alguno, queda sin agendar. */
  create(
    ctx: TenantContext,
    dto: CreateWorkOrderDto,
  ): Promise<WorkOrderResponse> {
    const { tenantId } = ctx;
    const schedule = scheduleData(dto);

    return this.db.forTenant(ctx, async (tx) => {
      await assertSite(tx, tenantId, dto.customerSiteId);
      await findEquipment(tx, tenantId, dto.customerSiteId, dto.equipmentId);
      await findAssignee(tx, tenantId, dto.assigneeId);

      const status: WorkOrderStatus =
        dto.scheduledDate && dto.assigneeId ? 'SCHEDULED' : 'DRAFT';
      const { id } = await tx.workOrder.create({
        data: {
          tenantId,
          number: await nextWorkOrderNumber(tx, tenantId),
          customerSiteId: dto.customerSiteId,
          equipmentId: dto.equipmentId ?? null,
          serviceType: dto.serviceType,
          priority: dto.priority ?? 'NORMAL',
          description: dto.description,
          status,
          ...schedule,
          createdByMembershipId: ctx.membershipId,
        },
        select: { id: true },
      });
      await tx.workOrderChecklistItem.createMany({
        data: checklistFor(dto.serviceType).map((item) => ({
          tenantId,
          workOrderId: id,
          ...item,
        })),
      });
      await addEvents(tx, ctx, id, [{ kind: 'CREATED', toStatus: status }]);
      return this.detail(tx, tenantId, id);
    });
  }

  /** Datos del trabajo: qué, dónde y con qué equipo. */
  update(
    ctx: TenantContext,
    id: string,
    dto: UpdateWorkOrderDto,
  ): Promise<WorkOrderResponse> {
    const { tenantId } = ctx;
    return this.change(ctx, id, dto.version, async (tx, order) => {
      if (isFinal(order.status)) throw workOrderClosed();

      const siteId = dto.customerSiteId ?? order.customerSiteId;
      const siteChanged = siteId !== order.customerSiteId;
      const serviceType = dto.serviceType ?? order.serviceType;
      const serviceChanged = serviceType !== order.serviceType;
      // Ya hay pasos hechos en ese lugar, con el checklist de ese servicio.
      if ((siteChanged || serviceChanged) && order.startedAt) {
        throw workOrderStarted();
      }
      if (siteChanged) await assertSite(tx, tenantId, siteId);

      // Un equipo es de una sola sede: al cambiarla, el anterior no sirve.
      const equipmentId =
        dto.equipmentId !== undefined
          ? dto.equipmentId
          : siteChanged
            ? null
            : order.equipmentId;
      const equipment = await findEquipment(tx, tenantId, siteId, equipmentId);

      if (serviceChanged) {
        await tx.workOrderChecklistItem.deleteMany({
          where: { tenantId, workOrderId: id },
        });
        await tx.workOrderChecklistItem.createMany({
          data: checklistFor(serviceType).map((item) => ({
            tenantId,
            workOrderId: id,
            ...item,
          })),
        });
      }

      return {
        data: {
          customerSiteId: siteId,
          equipmentId,
          serviceType,
          ...(dto.priority === undefined ? {} : { priority: dto.priority }),
          ...(dto.description === undefined
            ? {}
            : { description: dto.description }),
        },
        events:
          equipmentId === order.equipmentId
            ? []
            : [
                {
                  kind: 'EQUIPMENT_CHANGED',
                  changes: changes(order.equipment, equipment),
                },
              ],
      };
    });
  }

  /**
   * Agenda, reprograma o reasigna en un solo paso. Con fecha y técnico la
   * orden queda agendada (también si estaba en pausa o esperando aprobación);
   * con datos incompletos solo puede quedar un borrador.
   */
  schedule(
    ctx: TenantContext,
    id: string,
    dto: ScheduleWorkOrderDto,
  ): Promise<WorkOrderResponse> {
    const data = scheduleData(dto);
    return this.change(ctx, id, dto.version, async (tx, order) => {
      if (isFinal(order.status)) throw workOrderClosed();

      const complete = Boolean(dto.scheduledDate && dto.assigneeId);
      const staysDraft = order.status === 'DRAFT' && !complete;
      if (order.status !== 'SCHEDULED' && !staysDraft) {
        assertTransition(order, data, 'SCHEDULED', ACTOR);
      } else if (order.status === 'SCHEDULED' && !complete) {
        throw transitionException('SCHEDULE_REQUIRED');
      }

      // Si sigue la misma persona, no se exige que su cuenta esté activa.
      const assignee =
        data.assignedMembershipId === order.assignedMembershipId
          ? currentAssignee(order)
          : await findAssignee(tx, ctx.tenantId, data.assignedMembershipId);

      const status: WorkOrderStatus = staysDraft ? 'DRAFT' : 'SCHEDULED';
      return {
        data: { ...data, status },
        events: [
          ...(status === order.status
            ? []
            : [statusEvent(order.status, status)]),
          ...agendaEvents(order, data, assignee),
        ],
      };
    });
  }

  transition(
    ctx: TenantContext,
    id: string,
    dto: TransitionWorkOrderDto,
  ): Promise<WorkOrderResponse> {
    return this.db.forTenant(ctx, async (tx) => {
      await transitionOrder(tx, ctx, id, ACTOR, dto);
      return this.detail(tx, ctx.tenantId, id);
    });
  }

  /** La oficina también puede cargar pasos, resultado y materiales. */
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

  /** Aplica un cambio de la oficina y devuelve la ficha actualizada. */
  private change(
    ctx: TenantContext,
    id: string,
    version: number,
    apply: (tx: Tx, order: ChangeRow) => Promise<ChangeResult>,
  ): Promise<WorkOrderResponse> {
    return this.db.forTenant(ctx, async (tx) => {
      await changeWorkOrder(tx, ctx, id, { actor: ACTOR, version }, (order) =>
        apply(tx, order),
      );
      return this.detail(tx, ctx.tenantId, id);
    });
  }

  private async detail(
    tx: Tx,
    tenantId: string,
    id: string,
  ): Promise<WorkOrderResponse> {
    const today = await tenantToday(tx, tenantId);
    return loadDetail(tx, { tenantId, today, actor: ACTOR }, id);
  }
}
