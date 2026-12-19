import { dateFromDb, timeFromDb } from '../../common/local-date.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Tx } from '../../prisma/scoped-db.js';
import { FINAL_STATUSES } from '../work-orders/domain/work-order-status.js';
import {
  EQUIPMENT_SELECT,
  PERSON_SELECT,
  toPerson,
  toPersonOrNull,
} from '../work-orders/work-order-select.js';
import {
  availablePlanActions,
  isOpenPlan,
  isRecentContact,
  maintenanceTiming,
  OPEN_PLAN_STATUSES,
} from './domain/maintenance-plan.js';
import type {
  MaintenanceContactResponse,
  MaintenanceGroupResponse,
  MaintenancePlanResponse,
  PlanWorkOrderResponse,
} from './dto/maintenance.dto.js';

/** Columnas de las respuestas de mantenimientos y su traducción a los DTO. */

export const CONTACT_SELECT = {
  id: true,
  channel: true,
  outcome: true,
  note: true,
  contactedAt: true,
  contactedBy: { select: PERSON_SELECT },
} satisfies Prisma.MaintenanceContactSelect;

const ORDER_LINK_SELECT = {
  id: true,
  number: true,
  status: true,
  scheduledDate: true,
  windowStart: true,
  windowEnd: true,
  assignee: { select: PERSON_SELECT },
} satisfies Prisma.WorkOrderSelect;

const PLAN_SELECT = {
  id: true,
  status: true,
  dueOn: true,
  intervalMonths: true,
  note: true,
  dismissReason: true,
  closedAt: true,
  createdAt: true,
  version: true,
  equipmentId: true,
  equipment: { select: { ...EQUIPMENT_SELECT, customerSiteId: true } },
  sourceWorkOrder: { select: { id: true, number: true } },
  confirmedWorkOrder: { select: ORDER_LINK_SELECT },
  createdBy: { select: PERSON_SELECT },
  closedBy: { select: PERSON_SELECT },
  contacts: {
    orderBy: [{ contactedAt: 'desc' }, { id: 'desc' }],
    take: 1,
    select: CONTACT_SELECT,
  },
} satisfies Prisma.MaintenancePlanSelect;

export const SITE_SELECT = {
  id: true,
  name: true,
  streetAddress: true,
  addressDetails: true,
  locality: true,
  customer: {
    select: {
      id: true,
      type: true,
      displayName: true,
      contactName: true,
      contactPhone: true,
    },
  },
} satisfies Prisma.CustomerSiteSelect;

type PlanRow = Prisma.MaintenancePlanGetPayload<{ select: typeof PLAN_SELECT }>;
type OrderLinkRow = Prisma.WorkOrderGetPayload<{
  select: typeof ORDER_LINK_SELECT;
}>;
type ContactRow = Prisma.MaintenanceContactGetPayload<{
  select: typeof CONTACT_SELECT;
}>;
type SiteRow = Prisma.CustomerSiteGetPayload<{ select: typeof SITE_SELECT }>;

/** Un plan y la sede de su equipo (para agrupar). */
export interface LoadedPlan {
  siteId: string;
  plan: MaintenancePlanResponse;
}

export const OPEN_PLAN_WHERE = {
  status: { in: [...OPEN_PLAN_STATUSES] },
} satisfies Prisma.MaintenancePlanWhereInput;

export const toContact = ({
  contactedBy,
  ...contact
}: ContactRow): MaintenanceContactResponse => ({
  ...contact,
  contactedBy: toPerson(contactedBy),
});

const toOrderLink = ({
  scheduledDate,
  windowStart,
  windowEnd,
  assignee,
  ...order
}: OrderLinkRow): PlanWorkOrderResponse => ({
  ...order,
  scheduledDate: scheduledDate ? dateFromDb(scheduledDate) : null,
  windowStart: windowStart ? timeFromDb(windowStart) : null,
  windowEnd: windowEnd ? timeFromDb(windowEnd) : null,
  assignee: toPersonOrNull(assignee),
});

function toPlan(
  row: PlanRow,
  today: string,
  openOrder: OrderLinkRow | undefined,
): MaintenancePlanResponse {
  const dueOn = dateFromDb(row.dueOn);
  const timing = maintenanceTiming({ status: row.status, dueOn }, today);
  const { customerSiteId: _site, ...equipment } = row.equipment;
  const open = isOpenPlan(row.status);
  return {
    id: row.id,
    status: row.status,
    dueOn,
    intervalMonths: row.intervalMonths,
    timing: timing?.timing ?? null,
    daysUntil: timing?.daysUntil ?? null,
    note: row.note,
    equipment,
    sourceWorkOrder: row.sourceWorkOrder,
    createdBy: toPerson(row.createdBy),
    createdAt: row.createdAt,
    confirmedWorkOrder: row.confirmedWorkOrder
      ? toOrderLink(row.confirmedWorkOrder)
      : null,
    dismissReason: row.dismissReason,
    closedAt: row.closedAt,
    closedBy: toPersonOrNull(row.closedBy),
    lastContact: row.contacts[0] ? toContact(row.contacts[0]) : null,
    openWorkOrder: open && openOrder ? toOrderLink(openOrder) : null,
    allowedActions: availablePlanActions(row.status),
    version: row.version,
  };
}

/**
 * Órdenes sin cerrar de cada equipo (la más próxima): avisan que ya hay una
 * visita en camino antes de escribirle al cliente.
 */
async function openOrdersByEquipment(
  tx: Tx,
  tenantId: string,
  equipmentIds: string[],
): Promise<Map<string, OrderLinkRow>> {
  if (equipmentIds.length === 0) return new Map();
  const rows = await tx.workOrder.findMany({
    where: {
      tenantId,
      equipmentId: { in: equipmentIds },
      status: { notIn: [...FINAL_STATUSES] },
    },
    orderBy: [
      { scheduledDate: { sort: 'asc', nulls: 'last' } },
      { number: 'asc' },
    ],
    select: { ...ORDER_LINK_SELECT, equipmentId: true },
  });
  const byEquipment = new Map<string, OrderLinkRow>();
  for (const { equipmentId, ...order } of rows) {
    if (equipmentId && !byEquipment.has(equipmentId)) {
      byEquipment.set(equipmentId, order);
    }
  }
  return byEquipment;
}

/** Planes completos, en el orden pedido. */
export async function loadPlans(
  tx: Tx,
  scope: { tenantId: string; today: string },
  where: Prisma.MaintenancePlanWhereInput,
  orderBy: Prisma.MaintenancePlanOrderByWithRelationInput[] = [
    { dueOn: 'asc' },
    { id: 'asc' },
  ],
): Promise<LoadedPlan[]> {
  const rows = await tx.maintenancePlan.findMany({
    where: { ...where, tenantId: scope.tenantId },
    orderBy,
    select: PLAN_SELECT,
  });
  const openOrders = await openOrdersByEquipment(tx, scope.tenantId, [
    ...new Set(
      rows.filter((row) => isOpenPlan(row.status)).map((r) => r.equipmentId),
    ),
  ]);
  return rows.map((row) => ({
    siteId: row.equipment.customerSiteId,
    plan: toPlan(row, scope.today, openOrders.get(row.equipmentId)),
  }));
}

export async function loadPlan(
  tx: Tx,
  scope: { tenantId: string; today: string },
  id: string,
): Promise<MaintenancePlanResponse | null> {
  const [loaded] = await loadPlans(tx, scope, { id });
  return loaded?.plan ?? null;
}

export async function loadSites(
  tx: Tx,
  tenantId: string,
  siteIds: string[],
): Promise<Map<string, SiteRow>> {
  if (siteIds.length === 0) return new Map();
  const rows = await tx.customerSite.findMany({
    where: { tenantId, id: { in: siteIds } },
    select: SITE_SELECT,
  });
  return new Map(rows.map((row) => [row.id, row]));
}

/** El contacto más nuevo de una lista de planes. */
function latestContact(
  plans: MaintenancePlanResponse[],
): MaintenanceContactResponse | null {
  let latest: MaintenanceContactResponse | null = null;
  for (const { lastContact } of plans) {
    if (
      lastContact &&
      (!latest || lastContact.contactedAt > latest.contactedAt)
    ) {
      latest = lastContact;
    }
  }
  return latest;
}

export function toGroup(
  site: SiteRow,
  plans: MaintenancePlanResponse[],
  offer: MaintenancePlanResponse[],
  now: Date,
): MaintenanceGroupResponse {
  const { customer, ...siteFields } = site;
  const lastContact = latestContact([...plans, ...offer]);
  return {
    site: siteFields,
    customer,
    plans,
    offer,
    lastContact,
    recentContact: isRecentContact(lastContact?.contactedAt, now),
  };
}

/** Agrupa por sede, respetando el orden de llegada de los planes. */
export function bySite(
  loaded: LoadedPlan[],
): Map<string, MaintenancePlanResponse[]> {
  const groups = new Map<string, MaintenancePlanResponse[]>();
  for (const { siteId, plan } of loaded) {
    const list = groups.get(siteId) ?? [];
    list.push(plan);
    groups.set(siteId, list);
  }
  return groups;
}
