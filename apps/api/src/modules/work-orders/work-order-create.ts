import type {
  ServiceType,
  WorkOrderPriority,
  WorkOrderStatus,
} from '../../generated/prisma/enums.js';
import type { Tx } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import { checklistFor } from './domain/checklist-templates.js';
import { nextWorkOrderNumber } from './domain/work-order-number.js';
import { addEvents, type scheduleData } from './work-order-change.js';

export interface NewWorkOrder {
  customerSiteId: string;
  equipmentId: string | null;
  serviceType: ServiceType;
  priority: WorkOrderPriority;
  description: string;
  /** Ya validada con `scheduleData`. */
  schedule: ReturnType<typeof scheduleData>;
}

/**
 * Alta de una orden con su número, su checklist y el evento de alta. Con fecha
 * y técnico nace agendada; si falta alguno, queda sin agendar. Las referencias
 * (sede, equipo, técnico) las valida quien llama.
 */
export async function insertWorkOrder(
  tx: Tx,
  ctx: TenantContext,
  order: NewWorkOrder,
): Promise<string> {
  const { tenantId } = ctx;
  const { schedule, ...data } = order;
  const status: WorkOrderStatus =
    schedule.scheduledDate && schedule.assignedMembershipId
      ? 'SCHEDULED'
      : 'DRAFT';
  const { id } = await tx.workOrder.create({
    data: {
      tenantId,
      number: await nextWorkOrderNumber(tx, tenantId),
      ...data,
      status,
      ...schedule,
      createdByMembershipId: ctx.membershipId,
    },
    select: { id: true },
  });
  await tx.workOrderChecklistItem.createMany({
    data: checklistFor(order.serviceType).map((item) => ({
      tenantId,
      workOrderId: id,
      ...item,
    })),
  });
  await addEvents(tx, ctx, id, [{ kind: 'CREATED', toStatus: status }]);
  return id;
}
