import { Injectable } from '@nestjs/common';
import { ValidationFailedException } from '../../common/http-exception.filter.js';
import { dateToDb } from '../../common/local-date.js';
import type { MaintenanceContactOutcome } from '../../generated/prisma/enums.js';
import { ScopedDb, type Tx } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import { scheduleData } from '../work-orders/work-order-change.js';
import { insertWorkOrder } from '../work-orders/work-order-create.js';
import { findAssignee } from '../work-orders/work-order-references.js';
import { SUMMARY_SELECT, toSummary } from '../work-orders/work-order-select.js';
import { tenantToday } from '../work-orders/work-orders-query.service.js';
import {
  checkConfirm,
  checkContact,
  checkContactedAt,
  checkDismiss,
  checkDueDate,
  checkInterval,
  checkReschedule,
  type RuleCheck,
} from './domain/maintenance-plan.js';
import type {
  ConfirmMaintenanceDto,
  ConfirmMaintenanceResponse,
  ContactFieldsDto,
  DismissMaintenanceDto,
  MaintenancePlanResponse,
  PlansResultResponse,
  PlanVersionDto,
  ProposeMaintenanceDto,
  ProposeMaintenanceResponse,
  RecordContactDto,
  UpdateMaintenancePlanDto,
} from './dto/maintenance.dto.js';
import {
  planChanged,
  planNotFound,
  plansFromDifferentSites,
  ruleException,
} from './maintenance-errors.js';
import { proposeMaintenance } from './maintenance-propose.js';
import { loadPlan, loadPlans } from './maintenance-select.js';

interface LockedPlan {
  id: string;
  status: MaintenancePlanResponse['status'];
  version: number;
  equipmentId: string;
  siteId: string;
}

/**
 * Cambios sobre el próximo mantenimiento, para la oficina (Hito 4,
 * incremento 2). Cada operación bloquea los planes, compara la `version` que
 * la persona tenía en pantalla (409 si otra los cambió o contactó) y la
 * incrementa: o queda todo, o nada.
 */
@Injectable()
export class MaintenanceService {
  constructor(private readonly db: ScopedDb) {}

  /** Desde la ficha del equipo: crea el plan, o cambia la fecha del abierto. */
  propose(
    ctx: TenantContext,
    dto: ProposeMaintenanceDto,
  ): Promise<ProposeMaintenanceResponse> {
    return this.db.forTenant(ctx, async (tx) => {
      const today = await tenantToday(tx, ctx.tenantId);
      const { planId, replacedDueOn } = await proposeMaintenance(
        tx,
        ctx,
        today,
        {
          equipmentId: dto.equipmentId,
          dueOn: dto.dueOn,
          intervalMonths: dto.intervalMonths,
          note: dto.note,
          sourceWorkOrderId: null,
          futureOnly: false,
        },
      );
      const plan = await loadPlan(
        tx,
        { tenantId: ctx.tenantId, today },
        planId,
      );
      return { plan: plan!, replacedDueOn };
    });
  }

  /** Fecha, intervalo o nota de un plan abierto. */
  update(
    ctx: TenantContext,
    id: string,
    dto: UpdateMaintenancePlanDto,
  ): Promise<MaintenancePlanResponse> {
    const { tenantId } = ctx;
    return this.db.forTenant(ctx, async (tx) => {
      const today = await tenantToday(tx, tenantId);
      const [plan] = await lockPlans(tx, tenantId, [
        { id, version: dto.version },
      ]);
      assertRule(checkReschedule(plan!.status));
      if (dto.dueOn !== undefined) {
        assertRule(checkDueDate(dto.dueOn, today, { futureOnly: false }));
      }
      assertRule(checkInterval(dto.intervalMonths));

      await tx.maintenancePlan.update({
        where: { tenantId_id: { tenantId, id } },
        data: {
          ...(dto.dueOn === undefined ? {} : { dueOn: dateToDb(dto.dueOn) }),
          ...(dto.intervalMonths === undefined
            ? {}
            : { intervalMonths: dto.intervalMonths }),
          ...(dto.note === undefined ? {} : { note: dto.note }),
          version: { increment: 1 },
        },
      });
      return (await loadPlan(tx, { tenantId, today }, id))!;
    });
  }

  /** «No contestó» o «Volver a llamar», en todos los planes elegidos de la sede. */
  recordContact(
    ctx: TenantContext,
    dto: RecordContactDto,
  ): Promise<PlansResultResponse> {
    return this.db.forTenant(ctx, async (tx) => {
      const plans = await lockPlans(tx, ctx.tenantId, dto.plans);
      const contactedAt = contactTime(dto.contactedAt);
      for (const plan of plans) {
        assertRule(checkContact(plan.status, dto.outcome));
      }
      for (const plan of plans) {
        await addContact(tx, ctx, plan.id, dto.outcome, dto, contactedAt);
        await tx.maintenancePlan.update({
          where: { tenantId_id: { tenantId: ctx.tenantId, id: plan.id } },
          data: { status: 'CONTACTED', version: { increment: 1 } },
        });
      }
      return { plans: await this.reload(tx, ctx.tenantId, plans) };
    });
  }

  /**
   * El cliente aceptó: una orden de mantenimiento preventivo por plan, en la
   * sede del equipo y con la misma agenda; cada plan queda confirmado con su
   * orden. Nunca se reutiliza una orden anterior.
   */
  confirm(
    ctx: TenantContext,
    dto: ConfirmMaintenanceDto,
  ): Promise<ConfirmMaintenanceResponse> {
    const { tenantId } = ctx;
    const schedule = scheduleData(dto);
    return this.db.forTenant(ctx, async (tx) => {
      const plans = await lockPlans(tx, tenantId, dto.plans);
      for (const plan of plans) assertRule(checkConfirm(plan.status));
      const contactedAt = dto.contact
        ? contactTime(dto.contact.contactedAt)
        : null;
      await findAssignee(tx, tenantId, dto.assigneeId);

      const now = new Date();
      const orderIds: string[] = [];
      for (const plan of plans) {
        const orderId = await insertWorkOrder(tx, ctx, {
          customerSiteId: plan.siteId,
          equipmentId: plan.equipmentId,
          serviceType: 'PREVENTIVE_MAINTENANCE',
          priority: dto.priority ?? 'NORMAL',
          description: dto.description,
          schedule,
        });
        orderIds.push(orderId);
        if (dto.contact && contactedAt) {
          await addContact(
            tx,
            ctx,
            plan.id,
            'CONFIRMED',
            dto.contact,
            contactedAt,
          );
        }
        await tx.maintenancePlan.update({
          where: { tenantId_id: { tenantId, id: plan.id } },
          data: {
            status: 'CONFIRMED',
            confirmedWorkOrderId: orderId,
            closedAt: now,
            closedByMembershipId: ctx.membershipId,
            version: { increment: 1 },
          },
        });
      }

      const today = await tenantToday(tx, tenantId);
      const orders = await tx.workOrder.findMany({
        where: { tenantId, id: { in: orderIds } },
        select: SUMMARY_SELECT,
      });
      return {
        workOrders: orderIds.map((id) =>
          toSummary(
            orders.find((order) => order.id === id)!,
            today,
          ),
        ),
        plans: await this.reload(tx, tenantId, plans),
      };
    });
  }

  /** No se va a hacer: queda en «Descartados» con el motivo. */
  dismiss(
    ctx: TenantContext,
    dto: DismissMaintenanceDto,
  ): Promise<PlansResultResponse> {
    const { tenantId } = ctx;
    return this.db.forTenant(ctx, async (tx) => {
      const plans = await lockPlans(tx, tenantId, dto.plans);
      for (const plan of plans)
        assertRule(checkDismiss(plan.status, dto.reason));
      const contactedAt = dto.contact
        ? contactTime(dto.contact.contactedAt)
        : null;

      const now = new Date();
      for (const plan of plans) {
        if (dto.contact && contactedAt) {
          await addContact(
            tx,
            ctx,
            plan.id,
            'DECLINED',
            dto.contact,
            contactedAt,
          );
        }
        await tx.maintenancePlan.update({
          where: { tenantId_id: { tenantId, id: plan.id } },
          data: {
            status: 'DISMISSED',
            dismissReason: dto.reason,
            closedAt: now,
            closedByMembershipId: ctx.membershipId,
            version: { increment: 1 },
          },
        });
      }
      return { plans: await this.reload(tx, tenantId, plans) };
    });
  }

  /** Los planes después del cambio, en el orden en que se pidieron. */
  private async reload(
    tx: Tx,
    tenantId: string,
    plans: LockedPlan[],
  ): Promise<MaintenancePlanResponse[]> {
    const today = await tenantToday(tx, tenantId);
    const loaded = await loadPlans(
      tx,
      { tenantId, today },
      { id: { in: plans.map((plan) => plan.id) } },
    );
    return plans.map(
      ({ id }) => loaded.find(({ plan }) => plan.id === id)!.plan,
    );
  }
}

function assertRule(check: RuleCheck): void {
  if (!check.ok) throw ruleException(check.error);
}

/**
 * Bloquea los planes (siempre en el mismo orden, para que dos operaciones
 * simultáneas no se traben), verifica que existan, sean de una misma sede y
 * no hayan cambiado desde que la persona los vio.
 */
async function lockPlans(
  tx: Tx,
  tenantId: string,
  requested: PlanVersionDto[],
): Promise<LockedPlan[]> {
  const ids = requested.map((plan) => plan.id);
  if (new Set(ids).size !== ids.length) {
    throw new ValidationFailedException({
      plans: ['Hay mantenimientos repetidos'],
    });
  }
  const sorted = [...ids].sort();
  await tx.$queryRaw`
    SELECT 1 FROM "maintenance_plans"
    WHERE "tenant_id" = ${tenantId}::uuid AND "id" = ANY(${sorted}::uuid[])
    ORDER BY "id"
    FOR UPDATE`;
  const rows = await tx.maintenancePlan.findMany({
    where: { tenantId, id: { in: ids } },
    select: {
      id: true,
      status: true,
      version: true,
      equipmentId: true,
      equipment: { select: { customerSiteId: true } },
    },
  });
  if (rows.length !== ids.length) throw planNotFound();
  const sites = new Set(rows.map((row) => row.equipment.customerSiteId));
  if (sites.size > 1) throw plansFromDifferentSites();

  return requested.map(({ id, version }) => {
    const row = rows.find((r) => r.id === id)!;
    if (row.version !== version) throw planChanged();
    return {
      id,
      status: row.status,
      version: row.version,
      equipmentId: row.equipmentId,
      siteId: row.equipment.customerSiteId,
    };
  });
}

/** Cuándo fue el contacto: el indicado (no futuro) o ahora. */
function contactTime(contactedAt: string | undefined): Date {
  const now = new Date();
  if (!contactedAt) return now;
  const date = new Date(contactedAt);
  assertRule(checkContactedAt(date, now));
  return date;
}

async function addContact(
  tx: Tx,
  ctx: TenantContext,
  planId: string,
  outcome: MaintenanceContactOutcome,
  fields: Pick<ContactFieldsDto, 'channel' | 'note'>,
  contactedAt: Date,
): Promise<void> {
  await tx.maintenanceContact.create({
    data: {
      tenantId: ctx.tenantId,
      maintenancePlanId: planId,
      channel: fields.channel,
      outcome,
      note: fields.note ?? null,
      contactedAt,
      contactedByMembershipId: ctx.membershipId,
    },
  });
}
