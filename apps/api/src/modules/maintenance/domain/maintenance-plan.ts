import type {
  MaintenanceContactOutcome,
  MaintenancePlanStatus,
} from '../../../generated/prisma/enums.js';

/**
 * Reglas del próximo mantenimiento (especificación §5.5; plan del Hito 4, §2).
 * Funciones puras: la API las consulta antes de cada cambio y la base respalda
 * las invariantes con CHECK y con el índice único de un plan abierto por equipo.
 *
 * Las fechas son días de la empresa (`YYYY-MM-DD`, sin zona): «hoy» lo calcula
 * quien llama con `todayIn(timeZone)`.
 */

/** «Próximo»: vence dentro de estos días (decisión 3). */
export const UPCOMING_WINDOW_DAYS = 30;
/** Un contacto en estos días se avisa antes de volver a escribirle al cliente. */
export const RECENT_CONTACT_DAYS = 3;
export const MIN_INTERVAL_MONTHS = 1;
export const MAX_INTERVAL_MONTHS = 60;
/** Lo más lejos que se puede sugerir una fecha (en meses desde hoy). */
export const MAX_MONTHS_AHEAD = 60;
/** Una fecha pasada se acepta (un equipo que ya debía revisarse) hasta este límite. */
export const MAX_DAYS_PAST = 365;

/** Planes que todavía esperan una respuesta del cliente. */
export const OPEN_PLAN_STATUSES: readonly MaintenancePlanStatus[] = [
  'PENDING',
  'CONTACTED',
];

export function isOpenPlan(status: MaintenancePlanStatus): boolean {
  return OPEN_PLAN_STATUSES.includes(status);
}

const DAY_MS = 86_400_000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parts(date: string): [number, number, number] {
  const match = DATE_PATTERN.exec(date);
  if (!match) throw new Error(`Fecha inválida: ${date}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function toUtc(date: string): number {
  const [year, month, day] = parts(date);
  return Date.UTC(year, month - 1, day);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Días de `from` a `to` (negativo si `to` es anterior). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

export function addDays(date: string, days: number): string {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

/**
 * Suma meses de calendario. Si el día no existe en el mes de llegada, queda el
 * último (31 de enero + 1 mes = 28 o 29 de febrero).
 */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = parts(date);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return fromUtc(target.getTime());
}

export type MaintenanceTiming = 'OVERDUE' | 'UPCOMING' | 'LATER';

/**
 * Qué tan cerca está la fecha. No es un estado guardado: cambia con los días.
 * Un plan confirmado o descartado no tiene vencimiento.
 */
export function maintenanceTiming(
  plan: { status: MaintenancePlanStatus; dueOn: string },
  today: string,
): { timing: MaintenanceTiming; daysUntil: number } | null {
  if (!isOpenPlan(plan.status)) return null;
  const daysUntil = daysBetween(today, plan.dueOn);
  const timing: MaintenanceTiming =
    daysUntil < 0
      ? 'OVERDUE'
      : daysUntil <= UPCOMING_WINDOW_DAYS
        ? 'UPCOMING'
        : 'LATER';
  return { timing, daysUntil };
}

/** Rango de fechas que vencen hasta el fin de la ventana de «próximo» (para filtrar en la base). */
export function upcomingUntil(today: string): string {
  return addDays(today, UPCOMING_WINDOW_DAYS);
}

export type MaintenanceRuleError =
  /** El plan ya está confirmado o descartado. */
  | 'PLAN_CLOSED'
  /** «Confirmó» y «No quiere» se registran al confirmar o descartar. */
  | 'OUTCOME_CLOSES_PLAN'
  | 'REASON_REQUIRED'
  | 'INTERVAL_OUT_OF_RANGE'
  /** El técnico solo sugiere fechas futuras. */
  | 'DUE_DATE_NOT_FUTURE'
  | 'DUE_DATE_TOO_EARLY'
  | 'DUE_DATE_TOO_LATE'
  | 'CONTACT_IN_FUTURE';

export type RuleCheck<T = object> =
  ({ ok: true } & T) | { ok: false; error: MaintenanceRuleError };

const fail = (error: MaintenanceRuleError) => ({ ok: false as const, error });

export function checkInterval(months: number | null | undefined): RuleCheck {
  if (months == null) return { ok: true };
  if (
    !Number.isInteger(months) ||
    months < MIN_INTERVAL_MONTHS ||
    months > MAX_INTERVAL_MONTHS
  ) {
    return fail('INTERVAL_OUT_OF_RANGE');
  }
  return { ok: true };
}

/**
 * Valida la fecha sugerida. Al finalizar una visita tiene que ser futura; la
 * oficina puede cargar una pasada (un equipo que ya debía revisarse), hasta un año.
 */
export function checkDueDate(
  dueOn: string,
  today: string,
  options: { futureOnly: boolean },
): RuleCheck {
  const days = daysBetween(today, dueOn);
  if (options.futureOnly && days <= 0) return fail('DUE_DATE_NOT_FUTURE');
  if (days < -MAX_DAYS_PAST) return fail('DUE_DATE_TOO_EARLY');
  if (dueOn > addMonths(today, MAX_MONTHS_AHEAD))
    return fail('DUE_DATE_TOO_LATE');
  return { ok: true };
}

/**
 * Fecha sugerida a partir de una fecha o de un intervalo desde hoy. Con los dos,
 * manda la fecha (el intervalo queda como referencia para la próxima vez).
 */
export function resolveDueDate(
  input: { dueOn?: string | null; intervalMonths?: number | null },
  today: string,
): string | null {
  if (input.dueOn) return input.dueOn;
  if (input.intervalMonths) return addMonths(today, input.intervalMonths);
  return null;
}

/** Registrar un contacto sin decisión del cliente (no contestó, volver a llamar). */
export function checkContact(
  status: MaintenancePlanStatus,
  outcome: MaintenanceContactOutcome,
): RuleCheck<{ status: MaintenancePlanStatus }> {
  if (!isOpenPlan(status)) return fail('PLAN_CLOSED');
  if (outcome === 'CONFIRMED' || outcome === 'DECLINED')
    return fail('OUTCOME_CLOSES_PLAN');
  return { ok: true, status: 'CONTACTED' };
}

/** El contacto no puede ser del futuro (con un margen por relojes desparejos). */
export function checkContactedAt(contactedAt: Date, now: Date): RuleCheck {
  return contactedAt.getTime() > now.getTime() + 5 * 60_000
    ? fail('CONTACT_IN_FUTURE')
    : { ok: true };
}

/** Confirmar: el cliente aceptó y se crea una orden nueva (nunca se reutiliza la anterior). */
export function checkConfirm(status: MaintenancePlanStatus): RuleCheck {
  return isOpenPlan(status) ? { ok: true } : fail('PLAN_CLOSED');
}

export function checkDismiss(
  status: MaintenancePlanStatus,
  reason: string | null | undefined,
): RuleCheck {
  if (!isOpenPlan(status)) return fail('PLAN_CLOSED');
  if (!reason?.trim()) return fail('REASON_REQUIRED');
  return { ok: true };
}

/** Cambiar la fecha, el intervalo o la nota de un plan abierto. No reinicia los contactos. */
export function checkReschedule(status: MaintenancePlanStatus): RuleCheck {
  return isOpenPlan(status) ? { ok: true } : fail('PLAN_CLOSED');
}

/** Hubo un contacto hace menos de `RECENT_CONTACT_DAYS` días. */
export function isRecentContact(
  lastContactedAt: Date | null | undefined,
  now: Date,
): boolean {
  if (!lastContactedAt) return false;
  return (
    now.getTime() - lastContactedAt.getTime() < RECENT_CONTACT_DAYS * DAY_MS
  );
}

export type PlanAction = 'CONTACT' | 'CONFIRM' | 'RESCHEDULE' | 'DISMISS';

/** Acciones posibles según el estado (para mostrar solo los botones que sirven). */
export function availablePlanActions(
  status: MaintenancePlanStatus,
): PlanAction[] {
  return isOpenPlan(status)
    ? ['CONTACT', 'CONFIRM', 'RESCHEDULE', 'DISMISS']
    : [];
}
