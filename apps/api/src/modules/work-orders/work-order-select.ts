import { dateFromDb, timeFromDb } from '../../common/local-date.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Tx } from '../../prisma/scoped-db.js';
import { OPEN_PLAN_STATUSES } from '../maintenance/domain/maintenance-plan.js';
import { parseMaterials } from './domain/materials.js';
import {
  availableTransitions,
  requiresReason,
  type TransitionActor,
} from './domain/work-order-status.js';
import type {
  ChecklistItemResponse,
  EquipmentHistoryItemResponse,
  WorkOrderEventChanges,
  WorkOrderPersonResponse,
  WorkOrderResponse,
  WorkOrderSummaryResponse,
} from './dto/work-orders.dto.js';
import { workOrderNotFound } from './work-order-errors.js';

/** Columnas de las respuestas de órdenes y su traducción a los DTO. */

export const PERSON_SELECT = {
  id: true,
  user: { select: { displayName: true } },
} satisfies Prisma.TenantMembershipSelect;

const BASE_SELECT = {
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
  assignee: { select: PERSON_SELECT },
} satisfies Prisma.WorkOrderSelect;

/** El último cambio de estado: de ahí sale el motivo del estado actual. */
const LAST_STATUS_EVENT = {
  where: { kind: 'STATUS_CHANGED' },
  orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  take: 1,
  select: { reason: true },
} satisfies Prisma.WorkOrder$eventsArgs;

export const CHECKLIST_ITEM_SELECT = {
  id: true,
  position: true,
  label: true,
  required: true,
  done: true,
  note: true,
  doneAt: true,
  doneBy: { select: PERSON_SELECT },
} satisfies Prisma.WorkOrderChecklistItemSelect;

const SITE_FIELDS = {
  id: true,
  name: true,
  streetAddress: true,
  addressDetails: true,
  locality: true,
} satisfies Prisma.CustomerSiteSelect;

export const EQUIPMENT_SELECT = {
  id: true,
  type: true,
  brand: true,
  model: true,
  location: true,
} satisfies Prisma.EquipmentSelect;

export const EQUIPMENT_DETAIL_SELECT = {
  ...EQUIPMENT_SELECT,
  serialNumber: true,
  capacityValue: true,
  capacityUnit: true,
} satisfies Prisma.EquipmentSelect;

export const SUMMARY_SELECT = {
  ...BASE_SELECT,
  version: true,
  site: {
    select: {
      ...SITE_FIELDS,
      customer: { select: { id: true, displayName: true } },
    },
  },
  equipment: { select: EQUIPMENT_SELECT },
  events: LAST_STATUS_EVENT,
} satisfies Prisma.WorkOrderSelect;

export const HISTORY_SELECT = {
  ...BASE_SELECT,
  resultSummary: true,
  materials: true,
  events: LAST_STATUS_EVENT,
} satisfies Prisma.WorkOrderSelect;

const DETAIL_SELECT = {
  ...BASE_SELECT,
  version: true,
  equipmentId: true,
  fromMaintenancePlan: { select: { id: true, dueOn: true } },
  resultSummary: true,
  materials: true,
  startedAt: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: PERSON_SELECT },
  site: {
    select: {
      ...SITE_FIELDS,
      province: true,
      postalCode: true,
      accessNotes: true,
      customer: {
        select: {
          id: true,
          displayName: true,
          contactName: true,
          contactPhone: true,
        },
      },
    },
  },
  equipment: { select: EQUIPMENT_DETAIL_SELECT },
  checklist: {
    orderBy: { position: 'asc' },
    select: CHECKLIST_ITEM_SELECT,
  },
  events: {
    // Los eventos de una misma operación comparten hora: el cambio de estado va
    // primero (orden del enum).
    orderBy: [{ createdAt: 'asc' }, { kind: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      kind: true,
      fromStatus: true,
      toStatus: true,
      reason: true,
      changes: true,
      createdAt: true,
      actor: { select: PERSON_SELECT },
    },
  },
} satisfies Prisma.WorkOrderSelect;

type BaseRow = Prisma.WorkOrderGetPayload<{ select: typeof BASE_SELECT }>;
type PersonRow = NonNullable<BaseRow['assignee']>;
type SummaryRow = Prisma.WorkOrderGetPayload<{ select: typeof SUMMARY_SELECT }>;
type HistoryRow = Prisma.WorkOrderGetPayload<{ select: typeof HISTORY_SELECT }>;

export const toPerson = ({ id, user }: PersonRow): WorkOrderPersonResponse => ({
  id,
  displayName: user.displayName,
});

export const toPersonOrNull = (person: PersonRow | null) =>
  person ? toPerson(person) : null;

/** Fechas y horas como texto, y la persona asignada. */
const localFields = (row: BaseRow) => ({
  scheduledDate: row.scheduledDate ? dateFromDb(row.scheduledDate) : null,
  windowStart: row.windowStart ? timeFromDb(row.windowStart) : null,
  windowEnd: row.windowEnd ? timeFromDb(row.windowEnd) : null,
  assignee: toPersonOrNull(row.assignee),
});

/** `today` es el día de la empresa, no el del servidor. */
export const isOverdue = (
  row: Pick<BaseRow, 'status' | 'scheduledDate'>,
  today: string,
) =>
  row.status === 'SCHEDULED' &&
  row.scheduledDate !== null &&
  dateFromDb(row.scheduledDate) < today;

export function toSummary(
  { events, ...row }: SummaryRow,
  today: string,
): WorkOrderSummaryResponse {
  return {
    ...row,
    ...localFields(row),
    statusReason: events[0]?.reason ?? null,
    overdue: isOverdue(row, today),
  };
}

export function toHistoryItem({
  events,
  ...row
}: HistoryRow): EquipmentHistoryItemResponse {
  return {
    ...row,
    ...localFields(row),
    materials: parseMaterials(row.materials),
    statusReason: events[0]?.reason ?? null,
  };
}

export const toChecklistItem = ({
  doneBy,
  ...item
}: Prisma.WorkOrderChecklistItemGetPayload<{
  select: typeof CHECKLIST_ITEM_SELECT;
}>): ChecklistItemResponse => ({ ...item, doneBy: toPersonOrNull(doneBy) });

/** Ficha completa, con los pasos que puede dar quien consulta. */
export async function loadDetail(
  tx: Tx,
  scope: { tenantId: string; today: string; actor: TransitionActor },
  id: string,
): Promise<WorkOrderResponse> {
  const row = await tx.workOrder.findUnique({
    where: { tenantId_id: { tenantId: scope.tenantId, id } },
    select: DETAIL_SELECT,
  });
  if (!row) {
    throw workOrderNotFound();
  }

  const {
    equipment,
    equipmentId,
    fromMaintenancePlan,
    createdBy,
    checklist,
    events,
    ...order
  } = row;
  const lastStatusEvent = events.findLast((e) => e.kind === 'STATUS_CHANGED');

  return {
    ...order,
    ...localFields(row),
    statusReason: lastStatusEvent?.reason ?? null,
    overdue: isOverdue(row, scope.today),
    createdBy: toPerson(createdBy),
    equipment: equipment ? toEquipmentDetail(equipment) : null,
    materials: parseMaterials(order.materials),
    checklist: checklist.map(toChecklistItem),
    events: events.map(({ changes, actor, ...event }) => ({
      ...event,
      // Lo escribe solo WorkOrdersService, con esta forma (y un CHECK en la base).
      changes: changes as unknown as WorkOrderEventChanges | null,
      actor: toPerson(actor),
    })),
    allowedTransitions: availableTransitions(row.status, scope.actor).map(
      (to) => ({ to, requiresReason: requiresReason(row.status, to) }),
    ),
    fromMaintenancePlan: fromMaintenancePlan
      ? {
          id: fromMaintenancePlan.id,
          dueOn: dateFromDb(fromMaintenancePlan.dueOn),
        }
      : null,
    nextMaintenance: await openMaintenance(tx, scope.tenantId, equipmentId),
  };
}

/** El mantenimiento abierto del equipo (a lo sumo uno). */
export async function openMaintenance(
  tx: Tx,
  tenantId: string,
  equipmentId: string | null,
): Promise<{ id: string; dueOn: string } | null> {
  if (!equipmentId) return null;
  const plan = await tx.maintenancePlan.findFirst({
    where: {
      tenantId,
      equipmentId,
      status: { in: [...OPEN_PLAN_STATUSES] },
    },
    select: { id: true, dueOn: true },
  });
  return plan ? { id: plan.id, dueOn: dateFromDb(plan.dueOn) } : null;
}

export function toEquipmentDetail({
  capacityValue,
  capacityUnit,
  ...equipment
}: Prisma.EquipmentGetPayload<{ select: typeof EQUIPMENT_DETAIL_SELECT }>) {
  return {
    ...equipment,
    capacity:
      capacityValue !== null && capacityUnit !== null
        ? { value: capacityValue.toNumber(), unit: capacityUnit }
        : null,
  };
}
