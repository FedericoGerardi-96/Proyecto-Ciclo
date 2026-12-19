import { Injectable } from '@nestjs/common';
import { dateToDb } from '../../common/local-date.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { ScopedDb } from '../../prisma/scoped-db.js';
import { addDays } from '../maintenance/domain/maintenance-plan.js';
import {
  findGroups,
  maintenanceCounts,
  nextOpenPlan,
  viewWhere,
} from '../maintenance/maintenance-query.service.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import { FINAL_STATUSES } from '../work-orders/domain/work-order-status.js';
import { tenantToday } from '../work-orders/work-orders-query.service.js';
import type { DashboardResponse } from './dashboard.dto.js';

/** Clientes para contactar que muestra el inicio. */
const DASHBOARD_GROUPS = 5;

/** Lunes de la semana de `date` (YYYY-MM-DD). */
export function weekStart(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = domingo
  return addDays(date, -((weekday + 6) % 7));
}

/**
 * El inicio de la oficina en un solo pedido (Hito 4): los números que llevan
 * a listas filtradas y los clientes a los que conviene escribirles.
 */
@Injectable()
export class DashboardService {
  constructor(private readonly db: ScopedDb) {}

  get(ctx: TenantContext): Promise<DashboardResponse> {
    const { tenantId } = ctx;
    return this.db.forTenant(ctx, async (tx) => {
      const today = await tenantToday(tx, tenantId);
      const monday = weekStart(today);
      const count = (where: Prisma.WorkOrderWhereInput) =>
        tx.workOrder.count({ where: { ...where, tenantId } });

      // De a una: comparten la conexión de la transacción.
      const visitsToday = await count({
        scheduledDate: dateToDb(today),
        status: { notIn: ['DRAFT', 'CANCELLED'] },
      });
      const unassigned = await count({
        assignedMembershipId: null,
        status: { notIn: [...FINAL_STATUSES] },
      });
      const inProgress = await count({ status: 'IN_PROGRESS' });
      const completedThisWeek = await count({
        status: 'COMPLETED',
        scheduledDate: { gte: dateToDb(monday), lte: dateToDb(today) },
      });
      const maintenance = await maintenanceCounts(tx, tenantId, today);
      const groups = await findGroups(
        tx,
        tenantId,
        today,
        viewWhere('TO_CONTACT', today),
        { view: 'TO_CONTACT', skip: 0, take: DASHBOARD_GROUPS, offer: false },
      );

      return {
        today,
        weekStart: monday,
        counts: {
          visitsToday,
          unassigned,
          inProgress,
          completedThisWeek,
          maintenanceToContact: maintenance.toContact,
          maintenanceOverdue: maintenance.toContactOverdue,
        },
        maintenanceGroups: groups.items,
        nextMaintenance: await nextOpenPlan(tx, tenantId),
      };
    });
  }
}
