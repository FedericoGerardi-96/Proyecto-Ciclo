import { ValidationFailedException } from '../../common/http-exception.filter.js';
import {
  dateFromDb,
  dateToDb,
  timeFromDb,
  timeToDb,
} from '../../common/local-date.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { WorkOrderStatus } from '../../generated/prisma/enums.js';
import type { Tx } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import {
  checkTransition,
  type TransitionActor,
} from './domain/work-order-status.js';
import type {
  CreateWorkOrderDto,
  ScheduleSnapshot,
  WorkOrderEquipmentResponse,
  WorkOrderPersonResponse,
} from './dto/work-orders.dto.js';
import {
  transitionException,
  workOrderChanged,
  workOrderNotFound,
} from './work-order-errors.js';
import { EQUIPMENT_SELECT } from './work-order-select.js';

/**
 * Esqueleto de todo cambio sobre una orden, de la oficina o del técnico, y los
 * eventos del historial que genera.
 */

/** Lo que hace falta de una orden para cambiarla y registrar el antes y el después. */
const CHANGE_SELECT = {
  status: true,
  version: true,
  serviceType: true,
  customerSiteId: true,
  equipmentId: true,
  scheduledDate: true,
  windowStart: true,
  windowEnd: true,
  assignedMembershipId: true,
  resultSummary: true,
  startedAt: true,
  assignee: { select: { id: true, user: { select: { displayName: true } } } },
  equipment: { select: EQUIPMENT_SELECT },
  checklist: { select: { required: true, done: true } },
} satisfies Prisma.WorkOrderSelect;

export type ChangeRow = Prisma.WorkOrderGetPayload<{
  select: typeof CHANGE_SELECT;
}>;

export type NewEvent = Pick<
  Prisma.WorkOrderEventCreateManyInput,
  'kind' | 'fromStatus' | 'toStatus' | 'reason' | 'changes'
>;

export interface ChangeResult {
  data?: Prisma.WorkOrderUncheckedUpdateInput;
  events?: NewEvent[];
}

/**
 * Una visita es de quien la tiene asignada desde que está agendada. Sin fecha
 * (borrador, o cancelada desde borrador) todavía no es una visita de nadie.
 */
export const isOwnVisit = (
  ctx: Pick<TenantContext, 'membershipId'>,
  order: { assignedMembershipId: string | null; scheduledDate: Date | null },
): boolean =>
  order.assignedMembershipId === ctx.membershipId &&
  order.scheduledDate !== null;

/** El mismo criterio, como filtro de consulta. */
export const ownVisitWhere = (ctx: Pick<TenantContext, 'membershipId'>) =>
  ({
    assignedMembershipId: ctx.membershipId,
    scheduledDate: { not: null },
  }) satisfies Prisma.WorkOrderWhereInput;

/**
 * Bloquea la orden, verifica que quien pide el cambio la pueda ver, compara la
 * `version` que tenía en pantalla (409 si otra persona la cambió), aplica el
 * cambio y agrega los eventos: o queda todo, o nada. El bloqueo hace esperar a
 * un cambio simultáneo, que después encuentra la versión nueva.
 *
 * Con `version: null` (lo que se carga durante la visita: pasos, resultado y
 * materiales) no se compara ni se incrementa: guardar un paso no debe hacer
 * fallar la próxima decisión de la oficina ni del técnico. El bloqueo igual
 * ordena esos guardados respecto de, por ejemplo, la finalización.
 */
export async function changeWorkOrder(
  tx: Tx,
  ctx: TenantContext,
  id: string,
  options: { actor: TransitionActor; version: number | null },
  apply: (order: ChangeRow) => Promise<ChangeResult>,
): Promise<void> {
  const key = { tenantId_id: { tenantId: ctx.tenantId, id } };
  await tx.$queryRaw`
    SELECT 1 FROM "work_orders"
    WHERE "tenant_id" = ${ctx.tenantId}::uuid AND "id" = ${id}::uuid
    FOR UPDATE`;
  const order = await tx.workOrder.findUnique({
    where: key,
    select: CHANGE_SELECT,
  });
  // Ajena (otra empresa, u otro técnico) o inexistente: misma respuesta.
  if (
    !order ||
    (options.actor === 'ASSIGNED_TECHNICIAN' && !isOwnVisit(ctx, order))
  ) {
    throw workOrderNotFound();
  }
  if (options.version !== null && order.version !== options.version) {
    throw workOrderChanged();
  }

  const { data = {}, events = [] } = await apply(order);
  if (options.version !== null || Object.keys(data).length > 0) {
    await tx.workOrder.update({
      where: key,
      data: {
        ...data,
        ...(options.version === null ? {} : { version: { increment: 1 } }),
      },
    });
  }
  await addEvents(tx, ctx, id, events);
}

// ---------------------------------------------------------------------------
// Estado e historial
// ---------------------------------------------------------------------------

/** Valida el paso con la agenda que va a quedar (la actual o la nueva). */
export function assertTransition(
  order: ChangeRow,
  schedule: Pick<ChangeRow, 'scheduledDate' | 'assignedMembershipId'>,
  to: WorkOrderStatus,
  actor: TransitionActor,
  reason?: string | null,
): void {
  const check = checkTransition(
    {
      ...order,
      scheduledDate: schedule.scheduledDate,
      assignedMembershipId: schedule.assignedMembershipId,
    },
    to,
    actor,
    reason,
  );
  if (!check.ok) throw transitionException(check.error);
}

export const statusEvent = (
  fromStatus: WorkOrderStatus,
  toStatus: WorkOrderStatus,
  reason?: string | null,
): NewEvent => ({
  kind: 'STATUS_CHANGED',
  fromStatus,
  toStatus,
  reason: reason ?? null,
});

/** Copia de los datos para el historial, que no se edita. */
export const changes = <
  T extends
    ScheduleSnapshot | WorkOrderPersonResponse | WorkOrderEquipmentResponse,
>(
  from: T | null,
  to: T | null,
) => ({ from, to }) as unknown as Prisma.InputJsonObject;

/** Los eventos de una misma operación comparten hora. */
export async function addEvents(
  tx: Tx,
  ctx: TenantContext,
  workOrderId: string,
  events: NewEvent[],
): Promise<void> {
  if (events.length === 0) return;
  const createdAt = new Date();
  await tx.workOrderEvent.createMany({
    data: events.map((event) => ({
      ...event,
      tenantId: ctx.tenantId,
      workOrderId,
      actorMembershipId: ctx.membershipId,
      createdAt,
    })),
  });
}

export const currentAssignee = ({
  assignee,
}: ChangeRow): WorkOrderPersonResponse | null =>
  assignee ? { id: assignee.id, displayName: assignee.user.displayName } : null;

// ---------------------------------------------------------------------------
// Agenda
// ---------------------------------------------------------------------------

type ScheduleInput = Pick<
  CreateWorkOrderDto,
  'scheduledDate' | 'windowStart' | 'windowEnd' | 'assigneeId'
>;

/** Valida la ventana horaria (igual que el CHECK de la base) y arma las columnas. */
export function scheduleData(input: ScheduleInput) {
  const { scheduledDate, windowStart, windowEnd, assigneeId } = input;
  if (windowStart && !scheduledDate) {
    throw new ValidationFailedException({
      scheduledDate: ['Para indicar un horario hace falta la fecha'],
    });
  }
  if (windowEnd && !windowStart) {
    throw new ValidationFailedException({
      windowStart: ['Falta el horario de inicio'],
    });
  }
  if (windowStart && windowEnd && windowEnd <= windowStart) {
    throw new ValidationFailedException({
      windowEnd: ['El horario de fin debe ser posterior al de inicio'],
    });
  }
  return {
    scheduledDate: scheduledDate ? dateToDb(scheduledDate) : null,
    windowStart: windowStart ? timeToDb(windowStart) : null,
    windowEnd: windowEnd ? timeToDb(windowEnd) : null,
    assignedMembershipId: assigneeId ?? null,
  };
}

function scheduleSnapshot(
  row: Pick<ChangeRow, 'scheduledDate' | 'windowStart' | 'windowEnd'>,
): ScheduleSnapshot | null {
  if (!row.scheduledDate) return null;
  return {
    scheduledDate: dateFromDb(row.scheduledDate),
    windowStart: row.windowStart ? timeFromDb(row.windowStart) : null,
    windowEnd: row.windowEnd ? timeFromDb(row.windowEnd) : null,
  };
}

/** Qué cambió de la agenda: la persona, la fecha u horario, o ambos. */
export function agendaEvents(
  order: ChangeRow,
  next: ReturnType<typeof scheduleData>,
  assignee: WorkOrderPersonResponse | null,
): NewEvent[] {
  const events: NewEvent[] = [];
  if (next.assignedMembershipId !== order.assignedMembershipId) {
    events.push({
      kind: 'ASSIGNMENT_CHANGED',
      changes: changes(currentAssignee(order), assignee),
    });
  }
  const before = scheduleSnapshot(order);
  const after = scheduleSnapshot(next);
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    events.push({ kind: 'SCHEDULE_CHANGED', changes: changes(before, after) });
  }
  return events;
}
