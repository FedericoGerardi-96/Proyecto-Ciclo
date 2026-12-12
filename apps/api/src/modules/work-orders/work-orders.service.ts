import { Injectable } from '@nestjs/common';
import { ValidationFailedException } from '../../common/http-exception.filter.js';
import {
  dateFromDb,
  dateToDb,
  timeFromDb,
  timeToDb,
} from '../../common/local-date.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { WorkOrderStatus } from '../../generated/prisma/enums.js';
import { ScopedDb, type Tx } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import { checklistFor } from './domain/checklist-templates.js';
import { nextWorkOrderNumber } from './domain/work-order-number.js';
import {
  checkTransition,
  isFinal,
  type TransitionActor,
} from './domain/work-order-status.js';
import type {
  CreateWorkOrderDto,
  ScheduleSnapshot,
  ScheduleWorkOrderDto,
  TransitionWorkOrderDto,
  UpdateWorkOrderDto,
  WorkOrderEquipmentResponse,
  WorkOrderPersonResponse,
  WorkOrderResponse,
} from './dto/work-orders.dto.js';
import {
  transitionException,
  workOrderChanged,
  workOrderClosed,
  workOrderNotFound,
  workOrderStarted,
} from './work-order-errors.js';
import { EQUIPMENT_SELECT, loadDetail } from './work-order-select.js';
import { tenantToday } from './work-orders-query.service.js';

const ACTOR: TransitionActor = 'COORDINATION';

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

type ChangeRow = Prisma.WorkOrderGetPayload<{ select: typeof CHANGE_SELECT }>;

type NewEvent = Pick<
  Prisma.WorkOrderEventCreateManyInput,
  'kind' | 'fromStatus' | 'toStatus' | 'reason' | 'changes'
>;

type ScheduleInput = Pick<
  CreateWorkOrderDto,
  'scheduledDate' | 'windowStart' | 'windowEnd' | 'assigneeId'
>;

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
        assertTransition(order, data, 'SCHEDULED');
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
    { version, to, reason }: TransitionWorkOrderDto,
  ): Promise<WorkOrderResponse> {
    return this.change(ctx, id, version, async (_tx, order) => {
      assertTransition(order, order, to, reason);
      const now = new Date();
      // Quitar de la agenda libera el día y a la persona.
      const agenda = to === 'DRAFT' ? scheduleData({}) : null;
      return {
        data: {
          status: to,
          // El inicio es el de la primera vez: retomar no lo cambia.
          ...(to === 'IN_PROGRESS' && !order.startedAt
            ? { startedAt: now }
            : {}),
          ...(to === 'COMPLETED' ? { completedAt: now } : {}),
          ...agenda,
        },
        events: [
          statusEvent(order.status, to, reason),
          ...(agenda ? agendaEvents(order, agenda, null) : []),
        ],
      };
    });
  }

  /**
   * Esqueleto de todo cambio: bloquear, comparar versión, aplicar y registrar.
   * El bloqueo hace esperar a un cambio simultáneo, que después encuentra la
   * versión nueva y responde 409.
   */
  private change(
    ctx: TenantContext,
    id: string,
    version: number,
    apply: (
      tx: Tx,
      order: ChangeRow,
    ) => Promise<{
      data: Prisma.WorkOrderUncheckedUpdateInput;
      events: NewEvent[];
    }>,
  ): Promise<WorkOrderResponse> {
    const key = { tenantId_id: { tenantId: ctx.tenantId, id } };
    return this.db.forTenant(ctx, async (tx) => {
      await tx.$queryRaw`
        SELECT 1 FROM "work_orders"
        WHERE "tenant_id" = ${ctx.tenantId}::uuid AND "id" = ${id}::uuid
        FOR UPDATE`;
      const order = await tx.workOrder.findUnique({
        where: key,
        select: CHANGE_SELECT,
      });
      if (!order) throw workOrderNotFound();
      if (order.version !== version) throw workOrderChanged();

      const { data, events } = await apply(tx, order);
      await tx.workOrder.update({
        where: key,
        data: { ...data, version: { increment: 1 } },
      });
      await addEvents(tx, ctx, id, events);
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

// ---------------------------------------------------------------------------
// Estado e historial
// ---------------------------------------------------------------------------

/** Valida el paso con la agenda que va a quedar (la actual o la nueva). */
function assertTransition(
  order: ChangeRow,
  schedule: Pick<ChangeRow, 'scheduledDate' | 'assignedMembershipId'>,
  to: WorkOrderStatus,
  reason?: string | null,
): void {
  const check = checkTransition(
    {
      ...order,
      scheduledDate: schedule.scheduledDate,
      assignedMembershipId: schedule.assignedMembershipId,
    },
    to,
    ACTOR,
    reason,
  );
  if (!check.ok) throw transitionException(check.error);
}

const statusEvent = (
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
const changes = <
  T extends
    ScheduleSnapshot | WorkOrderPersonResponse | WorkOrderEquipmentResponse,
>(
  from: T | null,
  to: T | null,
) => ({ from, to }) as unknown as Prisma.InputJsonObject;

/** Qué cambió de la agenda: la persona, la fecha u horario, o ambos. */
function agendaEvents(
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

/** Los eventos de una misma operación comparten hora. */
async function addEvents(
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

// ---------------------------------------------------------------------------
// Agenda
// ---------------------------------------------------------------------------

/** Valida la ventana horaria (igual que el CHECK de la base) y arma las columnas. */
function scheduleData(input: ScheduleInput) {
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

// ---------------------------------------------------------------------------
// Referencias del body: inexistente, de otra empresa o de otra sede es un dato
// inválido (misma respuesta en todos los casos). Las FK compuestas lo respaldan.
// ---------------------------------------------------------------------------

async function assertSite(tx: Tx, tenantId: string, id: string): Promise<void> {
  const site = await tx.customerSite.findUnique({
    where: { tenantId_id: { tenantId, id } },
    select: { id: true },
  });
  if (!site) {
    throw new ValidationFailedException({
      customerSiteId: ['La sede no existe'],
    });
  }
}

async function findEquipment(
  tx: Tx,
  tenantId: string,
  customerSiteId: string,
  id: string | null | undefined,
): Promise<WorkOrderEquipmentResponse | null> {
  if (!id) return null;
  const equipment = await tx.equipment.findUnique({
    where: { tenantId_id: { tenantId, id }, customerSiteId },
    select: EQUIPMENT_SELECT,
  });
  if (!equipment) {
    throw new ValidationFailedException({
      equipmentId: ['El equipo no existe en esa sede'],
    });
  }
  return equipment;
}

async function findAssignee(
  tx: Tx,
  tenantId: string,
  id: string | null | undefined,
): Promise<WorkOrderPersonResponse | null> {
  if (!id) return null;
  const member = await tx.tenantMembership.findUnique({
    where: { tenantId_id: { tenantId, id }, status: 'ACTIVE' },
    select: { id: true, user: { select: { displayName: true } } },
  });
  if (!member) {
    throw new ValidationFailedException({
      assigneeId: ['La persona no existe o no está activa en la empresa'],
    });
  }
  return { id: member.id, displayName: member.user.displayName };
}

const currentAssignee = ({
  assignee,
}: ChangeRow): WorkOrderPersonResponse | null =>
  assignee ? { id: assignee.id, displayName: assignee.user.displayName } : null;
