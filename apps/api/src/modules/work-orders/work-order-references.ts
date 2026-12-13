import { ValidationFailedException } from '../../common/http-exception.filter.js';
import type { Tx } from '../../prisma/scoped-db.js';
import type {
  WorkOrderEquipmentResponse,
  WorkOrderPersonResponse,
} from './dto/work-orders.dto.js';
import { EQUIPMENT_SELECT } from './work-order-select.js';

// ---------------------------------------------------------------------------
// Referencias del body: inexistente, de otra empresa o de otra sede es un dato
// inválido (misma respuesta en todos los casos). Las FK compuestas lo respaldan.
// ---------------------------------------------------------------------------

export async function assertSite(
  tx: Tx,
  tenantId: string,
  id: string,
): Promise<void> {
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

export async function findEquipment(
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

export async function findAssignee(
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
