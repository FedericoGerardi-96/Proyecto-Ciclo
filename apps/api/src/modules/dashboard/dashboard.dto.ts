import { ApiProperty } from '@nestjs/swagger';
import {
  MaintenanceGroupResponse,
  MaintenanceNextResponse,
} from '../maintenance/dto/maintenance.dto.js';

/** Los números del inicio: cada uno lleva a su lista filtrada. */
export class DashboardCountsResponse {
  @ApiProperty({
    example: 4,
    description:
      'Órdenes agendadas para hoy, sin contar borradores ni canceladas',
  })
  visitsToday: number;
  @ApiProperty({
    example: 1,
    description:
      'Órdenes sin finalizar ni cancelar y sin técnico (`?unassigned=true`)',
  })
  unassigned: number;
  @ApiProperty({ example: 1 }) inProgress: number;
  @ApiProperty({
    example: 2,
    description:
      'Finalizadas agendadas entre el lunes (`weekStart`) y hoy (`?status=COMPLETED&dateFrom=&dateTo=`)',
  })
  completedThisWeek: number;
  @ApiProperty({
    example: 3,
    description: 'Mantenimientos abiertos que vencen en 30 días o menos',
  })
  maintenanceToContact: number;
  @ApiProperty({ example: 1, description: 'De los anteriores, los vencidos' })
  maintenanceOverdue: number;
}

export class DashboardResponse {
  @ApiProperty({ example: '2026-12-17', description: 'Día de la empresa' })
  today: string;
  @ApiProperty({ example: '2026-12-14', description: 'Lunes de esta semana' })
  weekStart: string;
  @ApiProperty({ type: DashboardCountsResponse })
  counts: DashboardCountsResponse;
  @ApiProperty({
    type: [MaintenanceGroupResponse],
    description:
      'Hasta 5 clientes para contactar, los más urgentes primero (sin planes para ofrecer)',
  })
  maintenanceGroups: MaintenanceGroupResponse[];
  @ApiProperty({
    nullable: true,
    type: MaintenanceNextResponse,
    description: 'El abierto que vence primero (para el estado vacío)',
  })
  nextMaintenance: MaintenanceNextResponse | null;
}
