import type { WorkOrderStatus } from '../../../generated/prisma/enums.js';

/**
 * Máquina de estados de una orden (especificación §5.4; plan del Hito 3, §2).
 * Función pura: la API la consulta antes de cada cambio de estado y la base
 * respalda las invariantes con CHECK (fecha y técnico, inicio, cierre).
 */

/** Quién pide el cambio: la oficina (propietario o coordinador) o el técnico asignado. */
export type TransitionActor = 'COORDINATION' | 'ASSIGNED_TECHNICIAN';

interface TransitionRule {
  /** Quiénes pueden hacerlo. */
  actors: readonly TransitionActor[];
  /** Exige un motivo o detalle escrito. */
  reason?: boolean;
}

const BOTH: readonly TransitionActor[] = [
  'COORDINATION',
  'ASSIGNED_TECHNICIAN',
];
const OFFICE: readonly TransitionActor[] = ['COORDINATION'];

/** Transiciones permitidas. Lo que no está acá, no se puede. */
const TRANSITIONS: Readonly<
  Record<WorkOrderStatus, Partial<Record<WorkOrderStatus, TransitionRule>>>
> = {
  DRAFT: {
    SCHEDULED: { actors: OFFICE },
    CANCELLED: { actors: OFFICE, reason: true },
  },
  SCHEDULED: {
    IN_PROGRESS: { actors: BOTH },
    DRAFT: { actors: OFFICE },
    CANCELLED: { actors: OFFICE, reason: true },
  },
  IN_PROGRESS: {
    ON_HOLD: { actors: BOTH, reason: true },
    WAITING_APPROVAL: { actors: BOTH, reason: true },
    COMPLETED: { actors: BOTH },
    CANCELLED: { actors: OFFICE, reason: true },
  },
  ON_HOLD: {
    IN_PROGRESS: { actors: BOTH },
    SCHEDULED: { actors: OFFICE },
    CANCELLED: { actors: OFFICE, reason: true },
  },
  WAITING_APPROVAL: {
    IN_PROGRESS: { actors: OFFICE },
    SCHEDULED: { actors: OFFICE },
    CANCELLED: { actors: OFFICE, reason: true },
  },
  COMPLETED: {},
  CANCELLED: {},
};

/** Estados finales: la orden ya no se edita (decisión 4: sin reapertura en este hito). */
export const FINAL_STATUSES: readonly WorkOrderStatus[] = [
  'COMPLETED',
  'CANCELLED',
];

/** Estados en los que el técnico está trabajando (o trabajó) en la visita. */
export const STARTED_STATUSES: readonly WorkOrderStatus[] = [
  'IN_PROGRESS',
  'ON_HOLD',
  'WAITING_APPROVAL',
];

export function isFinal(status: WorkOrderStatus): boolean {
  return FINAL_STATUSES.includes(status);
}

/** Lo que hace falta saber de la orden para validar un cambio de estado. */
export interface TransitionSubject {
  status: WorkOrderStatus;
  scheduledDate: Date | null;
  assignedMembershipId: string | null;
  resultSummary: string | null;
  checklist: readonly { required: boolean; done: boolean }[];
}

export type TransitionError =
  /** No existe ese paso desde el estado actual. */
  | 'INVALID_TRANSITION'
  /** Existe, pero no para quien lo pide. */
  | 'NOT_ALLOWED'
  | 'REASON_REQUIRED'
  /** Agendar exige fecha y técnico. */
  | 'SCHEDULE_REQUIRED'
  /** Finalizar exige el checklist obligatorio completo… */
  | 'CHECKLIST_INCOMPLETE'
  /** …y el resultado escrito. */
  | 'RESULT_REQUIRED';

export type TransitionCheck =
  { ok: true } | { ok: false; error: TransitionError };

/** Destinos posibles desde un estado para un actor (para mostrar solo los botones que sirven). */
export function availableTransitions(
  from: WorkOrderStatus,
  actor: TransitionActor,
): WorkOrderStatus[] {
  return (
    Object.entries(TRANSITIONS[from]) as [WorkOrderStatus, TransitionRule][]
  )
    .filter(([, rule]) => rule.actors.includes(actor))
    .map(([to]) => to);
}

export function requiresReason(
  from: WorkOrderStatus,
  to: WorkOrderStatus,
): boolean {
  return TRANSITIONS[from][to]?.reason === true;
}

/**
 * Valida un cambio de estado. El orden de los chequeos importa: primero si el
 * paso existe, después quién lo pide y al final los datos que exige.
 */
export function checkTransition(
  order: TransitionSubject,
  to: WorkOrderStatus,
  actor: TransitionActor,
  reason?: string | null,
): TransitionCheck {
  const rule = TRANSITIONS[order.status][to];
  if (!rule) return { ok: false, error: 'INVALID_TRANSITION' };
  if (!rule.actors.includes(actor)) return { ok: false, error: 'NOT_ALLOWED' };
  if (rule.reason && !reason?.trim())
    return { ok: false, error: 'REASON_REQUIRED' };

  const needsSchedule = to === 'SCHEDULED' || to === 'IN_PROGRESS';
  if (needsSchedule && (!order.scheduledDate || !order.assignedMembershipId)) {
    return { ok: false, error: 'SCHEDULE_REQUIRED' };
  }
  if (to === 'COMPLETED') {
    if (order.checklist.some((item) => item.required && !item.done)) {
      return { ok: false, error: 'CHECKLIST_INCOMPLETE' };
    }
    if (!order.resultSummary?.trim())
      return { ok: false, error: 'RESULT_REQUIRED' };
  }
  return { ok: true };
}
