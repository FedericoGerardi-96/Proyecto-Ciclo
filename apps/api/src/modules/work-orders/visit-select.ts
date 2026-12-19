import { dateFromDb, timeFromDb } from '../../common/local-date.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Tx } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import { parseMaterials } from './domain/materials.js';
import {
  availableTransitions,
  requiresReason,
} from './domain/work-order-status.js';
import type {
  ChecklistProgressResponse,
  VisitResponse,
  VisitSummaryResponse,
} from './dto/visits.dto.js';
import { ownVisitWhere } from './work-order-change.js';
import { workOrderNotFound } from './work-order-errors.js';
import {
  CHECKLIST_ITEM_SELECT,
  EQUIPMENT_DETAIL_SELECT,
  EQUIPMENT_SELECT,
  isOverdue,
  openMaintenance,
  PERSON_SELECT,
  toChecklistItem,
  toEquipmentDetail,
  toPersonOrNull,
} from './work-order-select.js';

/**
 * Columnas de «Mis visitas» y su traducción. Se eligen una por una (nada de
 * `include`): lo que no está acá, el técnico no lo recibe (plan, §3).
 */

/** El último evento que dejó la orden en su estado actual (alta o cambio). */
const CURRENT_STATUS_EVENT = {
  where: { toStatus: { not: null } },
  orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  take: 1,
  select: { reason: true, createdAt: true },
} satisfies Prisma.WorkOrder$eventsArgs;

export const VISIT_SELECT = {
  id: true,
  number: true,
  status: true,
  serviceType: true,
  priority: true,
  description: true,
  scheduledDate: true,
  windowStart: true,
  windowEnd: true,
  completedAt: true,
  version: true,
  site: {
    select: {
      name: true,
      streetAddress: true,
      addressDetails: true,
      locality: true,
      province: true,
      postalCode: true,
      accessNotes: true,
      customer: {
        select: { displayName: true, contactName: true, contactPhone: true },
      },
    },
  },
  equipment: { select: EQUIPMENT_SELECT },
  checklist: { select: { required: true, done: true } },
  events: CURRENT_STATUS_EVENT,
} satisfies Prisma.WorkOrderSelect;

const VISIT_DETAIL_SELECT = {
  ...VISIT_SELECT,
  equipmentId: true,
  resultSummary: true,
  materials: true,
  startedAt: true,
  equipment: { select: EQUIPMENT_DETAIL_SELECT },
  checklist: { orderBy: { position: 'asc' }, select: CHECKLIST_ITEM_SELECT },
} satisfies Prisma.WorkOrderSelect;

/** Visitas abiertas: las que todavía hay que hacer o terminar. */
export const OPEN_VISIT_STATUSES = [
  'SCHEDULED',
  'IN_PROGRESS',
  'ON_HOLD',
  'WAITING_APPROVAL',
] as const;

type VisitRow = Prisma.WorkOrderGetPayload<{ select: typeof VISIT_SELECT }>;

/** Lo común a la lista y la ficha. */
function visitFields(
  row: Omit<VisitRow, 'equipment'>,
  today: string,
): Omit<VisitSummaryResponse, 'equipment'> {
  const { events, checklist, scheduledDate, windowStart, windowEnd, ...rest } =
    row;
  return {
    ...rest,
    scheduledDate: scheduledDate ? dateFromDb(scheduledDate) : null,
    windowStart: windowStart ? timeFromDb(windowStart) : null,
    windowEnd: windowEnd ? timeFromDb(windowEnd) : null,
    overdue: isOverdue(row, today),
    statusReason: events[0]?.reason ?? null,
    statusChangedAt: events[0]?.createdAt ?? null,
    checklistProgress: progress(checklist),
  };
}

const progress = (
  items: readonly { required: boolean; done: boolean }[],
): ChecklistProgressResponse => ({
  done: items.filter((item) => item.done).length,
  total: items.length,
  requiredPending: items.filter((item) => item.required && !item.done).length,
});

export const toVisitSummary = (
  row: VisitRow,
  today: string,
): VisitSummaryResponse => ({
  ...visitFields(row, today),
  equipment: row.equipment,
});

/** Ficha de la visita, si es de quien consulta; si no, 404 (sea de quien sea). */
export async function loadVisit(
  tx: Tx,
  ctx: TenantContext,
  today: string,
  id: string,
): Promise<VisitResponse> {
  const row = await tx.workOrder.findFirst({
    where: { tenantId: ctx.tenantId, id, ...ownVisitWhere(ctx) },
    select: VISIT_DETAIL_SELECT,
  });
  if (!row) throw workOrderNotFound();

  const { equipment, equipmentId, checklist, materials, ...order } = row;
  return {
    ...visitFields({ ...order, checklist }, today),
    equipment: equipment ? toEquipmentDetail(equipment) : null,
    equipmentHistory: equipmentId
      ? await pastInterventions(tx, ctx.tenantId, equipmentId, id)
      : [],
    checklist: checklist.map(toChecklistItem),
    resultSummary: row.resultSummary,
    materials: parseMaterials(materials),
    startedAt: row.startedAt,
    allowedTransitions: availableTransitions(
      row.status,
      'ASSIGNED_TECHNICIAN',
    ).map((to) => ({ to, requiresReason: requiresReason(row.status, to) })),
    // Solo la fecha: el técnico no ve contactos ni el estado del plan (plan, §3).
    nextMaintenanceDue:
      (await openMaintenance(tx, ctx.tenantId, equipmentId))?.dueOn ?? null,
  };
}

/** Últimas visitas finalizadas en el equipo, sin contar la actual. */
async function pastInterventions(
  tx: Tx,
  tenantId: string,
  equipmentId: string,
  currentId: string,
): Promise<VisitResponse['equipmentHistory']> {
  const rows = await tx.workOrder.findMany({
    where: {
      tenantId,
      equipmentId,
      status: 'COMPLETED',
      id: { not: currentId },
    },
    orderBy: [{ completedAt: 'desc' }, { number: 'desc' }],
    take: 5,
    select: {
      id: true,
      number: true,
      serviceType: true,
      scheduledDate: true,
      resultSummary: true,
      completedAt: true,
      assignee: { select: PERSON_SELECT },
    },
  });
  return rows.map(({ scheduledDate, completedAt, assignee, ...row }) => ({
    ...row,
    scheduledDate: scheduledDate ? dateFromDb(scheduledDate) : null,
    // Finalizada: la base garantiza la fecha de cierre.
    completedAt: completedAt!,
    assignee: toPersonOrNull(assignee),
  }));
}
