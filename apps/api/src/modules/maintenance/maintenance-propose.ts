import { dateFromDb, dateToDb } from '../../common/local-date.js';
import type { Tx } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import {
  checkDueDate,
  checkInterval,
  resolveDueDate,
} from './domain/maintenance-plan.js';
import { equipmentNotFound, ruleException } from './maintenance-errors.js';
import { OPEN_PLAN_WHERE } from './maintenance-select.js';

export interface Proposal {
  equipmentId: string;
  dueOn?: string | null;
  intervalMonths?: number | null;
  /** Ausente = sin cambios (al reemplazar). */
  note?: string | null;
  /** La visita al final de la cual se sugirió; null = cargado a mano. */
  sourceWorkOrderId: string | null;
  /** Al finalizar una visita, la fecha tiene que ser futura. */
  futureOnly: boolean;
  /** Campo que se nombra en los errores de fecha. */
  field?: string;
}

/**
 * Sugiere el próximo mantenimiento de un equipo. Si ya tiene uno abierto, lo
 * reemplaza: nueva fecha e intervalo, y queda a nombre de quien la sugirió
 * ahora (sus contactos se conservan). Corre en la transacción de quien llama.
 *
 * Bloquea el equipo: dos sugerencias simultáneas se ordenan, y la segunda
 * encuentra el plan que creó la primera. El índice único de un plan abierto
 * por equipo respalda la regla.
 */
export async function proposeMaintenance(
  tx: Tx,
  ctx: TenantContext,
  today: string,
  proposal: Proposal,
): Promise<{ planId: string; replacedDueOn: string | null }> {
  const { tenantId } = ctx;
  const field = proposal.field ?? 'dueOn';

  const interval = checkInterval(proposal.intervalMonths);
  if (!interval.ok) throw ruleException(interval.error, field);
  const dueOn = resolveDueDate(proposal, today);
  if (!dueOn) throw ruleException('DUE_DATE_NOT_FUTURE', field);
  const date = checkDueDate(dueOn, today, { futureOnly: proposal.futureOnly });
  if (!date.ok) throw ruleException(date.error, field);

  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "equipment"
    WHERE "tenant_id" = ${tenantId}::uuid AND "id" = ${proposal.equipmentId}::uuid
    FOR UPDATE`;
  if (locked.length === 0) throw equipmentNotFound();

  const data = {
    dueOn: dateToDb(dueOn),
    intervalMonths: proposal.intervalMonths ?? null,
    sourceWorkOrderId: proposal.sourceWorkOrderId,
    createdByMembershipId: ctx.membershipId,
    ...(proposal.note === undefined ? {} : { note: proposal.note }),
  };
  const open = await tx.maintenancePlan.findFirst({
    where: { tenantId, equipmentId: proposal.equipmentId, ...OPEN_PLAN_WHERE },
    select: { id: true, dueOn: true },
  });
  if (open) {
    await tx.maintenancePlan.update({
      where: { tenantId_id: { tenantId, id: open.id } },
      data: { ...data, version: { increment: 1 } },
    });
    return { planId: open.id, replacedDueOn: dateFromDb(open.dueOn) };
  }
  const created = await tx.maintenancePlan.create({
    data: { ...data, tenantId, equipmentId: proposal.equipmentId },
    select: { id: true },
  });
  return { planId: created.id, replacedDueOn: null };
}
