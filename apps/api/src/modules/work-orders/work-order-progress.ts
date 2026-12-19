import { ValidationFailedException } from '../../common/http-exception.filter.js';
import type { Tx } from '../../prisma/scoped-db.js';
import { nextMaintenanceWithoutEquipment } from '../maintenance/maintenance-errors.js';
import { proposeMaintenance } from '../maintenance/maintenance-propose.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import {
  formatMaterials,
  MATERIALS_MAX_LENGTH,
  parseMaterials,
} from './domain/materials.js';
import {
  isFinal,
  STARTED_STATUSES,
  type TransitionActor,
} from './domain/work-order-status.js';
import type {
  ChecklistItemResponse,
  LinkEquipmentDto,
  TransitionWorkOrderDto,
  UpdateChecklistItemDto,
  WorkReportDto,
  WorkReportResponse,
} from './dto/work-orders.dto.js';
import {
  agendaEvents,
  assertTransition,
  changes,
  changeWorkOrder,
  type ChangeRow,
  scheduleData,
  statusEvent,
} from './work-order-change.js';
import {
  checklistItemNotFound,
  workNotStarted,
  workOrderClosed,
  workOrderHasEquipment,
} from './work-order-errors.js';
import { findEquipment } from './work-order-references.js';
import { tenantToday } from './work-orders-query.service.js';
import { CHECKLIST_ITEM_SELECT, toChecklistItem } from './work-order-select.js';

/**
 * El trabajo de una visita: estados, pasos del checklist, resultado,
 * materiales y equipo. Lo usan la oficina (cualquier orden) y quien tiene la
 * visita asignada (solo las suyas): `actor` decide cuál. Cada función corre
 * dentro de la transacción del llamador, que después lee la ficha que le
 * corresponde.
 */

/**
 * Cambia el estado. Al finalizar puede sugerir el próximo mantenimiento del
 * equipo, en la misma transacción: o quedan la orden finalizada y el plan, o
 * ninguno.
 */
export async function transitionOrder(
  tx: Tx,
  ctx: TenantContext,
  id: string,
  actor: TransitionActor,
  { version, to, reason, nextMaintenance }: TransitionWorkOrderDto,
): Promise<void> {
  if (nextMaintenance && to !== 'COMPLETED') {
    throw new ValidationFailedException({
      nextMaintenance: ['El próximo mantenimiento se sugiere al finalizar'],
    });
  }
  let equipmentId: string | null = null;
  await changeWorkOrder(tx, ctx, id, { actor, version }, async (order) => {
    if (nextMaintenance && !order.equipmentId) {
      throw nextMaintenanceWithoutEquipment();
    }
    equipmentId = order.equipmentId;
    assertTransition(order, order, to, actor, reason);
    const now = new Date();
    // Quitar de la agenda libera el día y a la persona.
    const agenda = to === 'DRAFT' ? scheduleData({}) : null;
    return {
      data: {
        status: to,
        // El inicio es el de la primera vez: retomar no lo cambia.
        ...(to === 'IN_PROGRESS' && !order.startedAt ? { startedAt: now } : {}),
        ...(to === 'COMPLETED' ? { completedAt: now } : {}),
        ...agenda,
      },
      events: [
        statusEvent(order.status, to, reason),
        ...(agenda ? agendaEvents(order, agenda, null) : []),
      ],
    };
  });
  if (nextMaintenance && equipmentId) {
    await proposeMaintenance(tx, ctx, await tenantToday(tx, ctx.tenantId), {
      equipmentId,
      dueOn: nextMaintenance.dueOn,
      intervalMonths: nextMaintenance.intervalMonths,
      sourceWorkOrderId: id,
      futureOnly: true,
      field: 'nextMaintenance.dueOn',
    });
  }
}

/**
 * Marca, desmarca o anota un paso. Repetir el mismo pedido (un reintento por
 * mala conexión) deja el paso igual: no cambia quién ni cuándo lo marcó.
 */
export async function updateChecklistItem(
  tx: Tx,
  ctx: TenantContext,
  workOrderId: string,
  itemId: string,
  actor: TransitionActor,
  dto: UpdateChecklistItemDto,
): Promise<ChecklistItemResponse> {
  await changeWorkOrder(
    tx,
    ctx,
    workOrderId,
    { actor, version: null },
    async (order) => {
      assertWorkOpen(order);
      const where = {
        tenantId: ctx.tenantId,
        workOrderId,
        id: itemId,
      };
      const item = await tx.workOrderChecklistItem.findFirst({
        where,
        select: { done: true },
      });
      if (!item) throw checklistItemNotFound();

      const marks =
        dto.done === undefined || dto.done === item.done
          ? {}
          : dto.done
            ? {
                done: true,
                doneAt: new Date(),
                doneByMembershipId: ctx.membershipId,
              }
            : { done: false, doneAt: null, doneByMembershipId: null };
      const note = dto.note === undefined ? {} : { note: dto.note };
      if (Object.keys(marks).length || Object.keys(note).length) {
        await tx.workOrderChecklistItem.updateMany({
          where,
          data: { ...marks, ...note },
        });
      }
      return {};
    },
  );
  return toChecklistItem(
    await tx.workOrderChecklistItem.findFirstOrThrow({
      where: { tenantId: ctx.tenantId, workOrderId, id: itemId },
      select: CHECKLIST_ITEM_SELECT,
    }),
  );
}

/** Resultado y materiales; cada campo se guarda por separado (autoguardado). */
export async function saveWorkReport(
  tx: Tx,
  ctx: TenantContext,
  id: string,
  actor: TransitionActor,
  dto: WorkReportDto,
): Promise<WorkReportResponse> {
  const materials =
    dto.materials === undefined ? undefined : formatMaterials(dto.materials);
  if (materials && materials.length > MATERIALS_MAX_LENGTH) {
    throw new ValidationFailedException({
      materials: [
        `La lista de materiales no puede superar los ${MATERIALS_MAX_LENGTH} caracteres`,
      ],
    });
  }
  await changeWorkOrder(
    tx,
    ctx,
    id,
    { actor, version: null },
    async (order) => {
      assertWorkOpen(order);
      return {
        data: {
          ...(dto.resultSummary === undefined
            ? {}
            : { resultSummary: dto.resultSummary }),
          ...(materials === undefined ? {} : { materials }),
        },
      };
    },
  );
  const row = await tx.workOrder.findUniqueOrThrow({
    where: { tenantId_id: { tenantId: ctx.tenantId, id } },
    select: { resultSummary: true, materials: true },
  });
  return {
    resultSummary: row.resultSummary,
    materials: parseMaterials(row.materials),
  };
}

/**
 * Quien hace la visita identifica el equipo de una orden «por identificar».
 * No reemplaza un equipo que ya eligió la oficina.
 */
export function linkEquipment(
  tx: Tx,
  ctx: TenantContext,
  id: string,
  actor: TransitionActor,
  { version, equipmentId }: LinkEquipmentDto,
): Promise<void> {
  return changeWorkOrder(tx, ctx, id, { actor, version }, async (order) => {
    if (isFinal(order.status)) throw workOrderClosed();
    if (order.equipmentId) throw workOrderHasEquipment();
    const equipment = await findEquipment(
      tx,
      ctx.tenantId,
      order.customerSiteId,
      equipmentId,
    );
    return {
      data: { equipmentId },
      events: [
        { kind: 'EQUIPMENT_CHANGED', changes: changes(null, equipment) },
      ],
    };
  });
}

/** Pasos, resultado y materiales se cargan con la visita empezada y abierta. */
function assertWorkOpen(order: ChangeRow): void {
  if (isFinal(order.status)) throw workOrderClosed();
  if (!STARTED_STATUSES.includes(order.status)) throw workNotStarted();
}
