import { ApiProperty, OmitType, PickType } from '@nestjs/swagger';
import { PageMeta, PageQueryDto } from '../../../common/pagination.js';
import { ServiceType } from '../../../generated/prisma/enums.js';
import {
  AllowedTransitionResponse,
  ChecklistItemResponse,
  MaterialLineResponse,
  WorkOrderBaseResponse,
  WorkOrderCustomerDetailResponse,
  WorkOrderEquipmentDetailResponse,
  WorkOrderEquipmentResponse,
  WorkOrderPersonResponse,
  WorkOrderSiteDetailResponse,
} from './work-orders.dto.js';

/**
 * «Mis visitas» (Hito 3, incremento 3): lo que ve quien hace el trabajo. Solo
 * los datos necesarios para llegar y trabajar (plan, §3): sin el email ni las
 * notas internas del cliente, sin sus otras sedes y sin el historial de la orden.
 */

export class VisitHistoryQueryDto extends PickType(PageQueryDto, [
  'page',
  'pageSize',
] as const) {}

/** Cliente: nombre, contacto y teléfono. */
export class VisitCustomerResponse extends OmitType(
  WorkOrderCustomerDetailResponse,
  ['id'] as const,
) {}

/** Sede: dirección e indicaciones de acceso. */
export class VisitSiteResponse extends OmitType(WorkOrderSiteDetailResponse, [
  'id',
  'customer',
] as const) {
  @ApiProperty({ type: VisitCustomerResponse })
  customer: VisitCustomerResponse;
}

export class ChecklistProgressResponse {
  @ApiProperty({ example: 2 }) done: number;
  @ApiProperty({ example: 6 }) total: number;
  @ApiProperty({
    example: 3,
    description: 'Pasos obligatorios sin hacer (para finalizar hacen falta 0)',
  })
  requiredPending: number;
}

/** Una visita en la lista. */
export class VisitSummaryResponse extends OmitType(WorkOrderBaseResponse, [
  'assignee',
] as const) {
  @ApiProperty({
    description: 'Agendada para un día que ya pasó y nadie la empezó',
  })
  overdue: boolean;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description: 'Desde cuándo está en el estado actual',
  })
  statusChangedAt: Date | null;
  @ApiProperty({ type: VisitSiteResponse }) site: VisitSiteResponse;
  @ApiProperty({
    nullable: true,
    type: WorkOrderEquipmentResponse,
    description: 'null = por identificar',
  })
  equipment: WorkOrderEquipmentResponse | null;
  @ApiProperty({ type: ChecklistProgressResponse })
  checklistProgress: ChecklistProgressResponse;
  @ApiProperty({ example: 1 }) version: number;
}

export class VisitListResponse {
  @ApiProperty({
    example: '2026-12-17',
    description: 'Día de hoy en la zona horaria de la empresa',
  })
  today: string;
  @ApiProperty({
    type: [VisitSummaryResponse],
    description:
      'Visitas abiertas (agendadas, en curso, en pausa o esperando aprobación), por día y horario',
  })
  items: VisitSummaryResponse[];
}

export class VisitHistoryPageResponse extends PageMeta {
  @ApiProperty({
    type: [VisitSummaryResponse],
    description: 'Finalizadas y canceladas, las más nuevas primero',
  })
  items: VisitSummaryResponse[];
}

/** Una intervención anterior en el mismo equipo. */
export class PastInterventionResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 41 }) number: number;
  @ApiProperty({ enum: ServiceType, enumName: 'ServiceType' })
  serviceType: ServiceType;
  @ApiProperty({ nullable: true, type: String, example: '2026-11-27' })
  scheduledDate: string | null;
  @ApiProperty({ nullable: true, type: WorkOrderPersonResponse })
  assignee: WorkOrderPersonResponse | null;
  @ApiProperty({ nullable: true, type: String }) resultSummary: string | null;
  @ApiProperty({ format: 'date-time' }) completedAt: Date;
}

/** Ficha de la visita: lo de la lista más el equipo, los pasos y lo cargado. */
export class VisitResponse extends OmitType(VisitSummaryResponse, [
  'equipment',
] as const) {
  @ApiProperty({ nullable: true, type: WorkOrderEquipmentDetailResponse })
  equipment: WorkOrderEquipmentDetailResponse | null;
  @ApiProperty({
    type: [PastInterventionResponse],
    description:
      'Últimas visitas finalizadas en el mismo equipo (hasta 5), las más nuevas primero',
  })
  equipmentHistory: PastInterventionResponse[];
  @ApiProperty({ type: [ChecklistItemResponse] })
  checklist: ChecklistItemResponse[];
  @ApiProperty({ nullable: true, type: String }) resultSummary: string | null;
  @ApiProperty({ type: [MaterialLineResponse] })
  materials: MaterialLineResponse[];
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  startedAt: Date | null;
  @ApiProperty({
    type: [AllowedTransitionResponse],
    description: 'Pasos que puede dar quien hace la visita',
  })
  allowedTransitions: AllowedTransitionResponse[];
  @ApiProperty({
    nullable: true,
    type: String,
    example: '2027-05-27',
    description:
      'Fecha del próximo mantenimiento sugerido del equipo; al finalizar, sugerir otra la reemplaza',
  })
  nextMaintenanceDue: string | null;
}

/** Un equipo de la sede, para identificar el de una visita «por identificar». */
export class SiteEquipmentResponse extends WorkOrderEquipmentResponse {
  @ApiProperty({ nullable: true, type: String }) serialNumber: string | null;
}
