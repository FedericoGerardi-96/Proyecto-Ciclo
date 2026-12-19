import { applyDecorators } from '@nestjs/common';
import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PickType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsUUID,
  Matches,
  Min,
  NotContains,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  OptionalText,
  PatchRequiredEnum,
  PatchRequiredText,
  RequiredText,
} from '../../../common/dto-fields.js';
import { PageMeta, PageQueryDto } from '../../../common/pagination.js';
import {
  EquipmentType,
  ServiceType,
  WorkOrderEventKind,
  WorkOrderPriority,
  WorkOrderStatus,
} from '../../../generated/prisma/enums.js';
import { CapacityResponse } from '../../equipment/dto/equipment.dto.js';
import { NextMaintenanceDto } from '../../maintenance/dto/next-maintenance.dto.js';
import {
  MATERIAL_SEPARATOR,
  MATERIALS_MAX_LINES,
} from '../domain/materials.js';

export const DESCRIPTION_MAX = 2000;
export const REASON_MAX = 1000;
/** Iguales a los CHECK y tipos de la base. */
export const RESULT_MAX = 4000;
export const CHECKLIST_NOTE_MAX = 500;

/** `?status=ON_HOLD,WAITING_APPROVAL` o `?status=ON_HOLD&status=…` → lista. */
const toList = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.split(',').filter(Boolean) : value;

/** `YYYY-MM-DD`, una fecha que exista. */
const LocalDate = () =>
  applyDecorators(
    Matches(/^20\d{2}-\d{2}-\d{2}$/, {
      message: '$property debe tener el formato AAAA-MM-DD',
    }),
    IsISO8601(
      { strict: true },
      { message: '$property no es una fecha válida' },
    ),
  );

const LocalTime = () =>
  applyDecorators(
    ApiPropertyOptional({ nullable: true, type: String, example: '09:00' }),
    IsOptional(),
    Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
      message: '$property debe tener el formato HH:mm',
    }),
  );

/** Versión que la persona tenía en pantalla: si la orden cambió, responde 409. */
export class VersionedDto {
  @ApiProperty({
    example: 3,
    minimum: 1,
    description: 'Última versión leída de la orden (control de concurrencia)',
  })
  @IsInt()
  @Min(1)
  version: number;
}

/** Cuándo y quién. Horas y fecha, en la zona de la empresa. */
class ScheduleFields {
  @ApiPropertyOptional({ nullable: true, type: String, example: '2026-12-17' })
  @IsOptional()
  @LocalDate()
  scheduledDate?: string | null;

  @LocalTime()
  windowStart?: string | null;

  @LocalTime()
  windowEnd?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    format: 'uuid',
    description:
      'Membresía activa de la empresa (GET /tenants/current/members)',
  })
  @IsOptional()
  @IsUUID()
  assigneeId?: string | null;
}

/** Alta: con fecha y técnico nace agendada; si falta alguno, queda sin agendar. */
export class CreateWorkOrderDto extends ScheduleFields {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  customerSiteId: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    format: 'uuid',
    description: 'Equipo de esa sede; ausente o null = por identificar',
  })
  @IsOptional()
  @IsUUID()
  equipmentId?: string | null;

  @ApiProperty({ enum: ServiceType, enumName: 'ServiceType' })
  @IsEnum(ServiceType)
  serviceType: ServiceType;

  @ApiPropertyOptional({
    enum: WorkOrderPriority,
    enumName: 'WorkOrderPriority',
    default: WorkOrderPriority.NORMAL,
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(WorkOrderPriority)
  priority?: WorkOrderPriority;

  @RequiredText(DESCRIPTION_MAX, { example: 'No enfría' })
  description: string;
}

/** Edición parcial de los datos del trabajo (la agenda va por `PUT /schedule`). */
export class UpdateWorkOrderDto extends VersionedDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Solo antes de empezar. Si cambia y no se indica equipo, queda por identificar',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  customerSiteId?: string;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  @IsOptional()
  @IsUUID()
  equipmentId?: string | null;

  @PatchRequiredEnum(ServiceType, 'ServiceType')
  serviceType?: ServiceType;

  @PatchRequiredEnum(WorkOrderPriority, 'WorkOrderPriority')
  priority?: WorkOrderPriority;

  @PatchRequiredText(DESCRIPTION_MAX)
  description?: string;
}

/** Reemplaza toda la agenda: un campo ausente o null queda sin dato. */
export class ScheduleWorkOrderDto extends ScheduleFields {
  @ApiProperty({ example: 3, minimum: 1 })
  @IsInt()
  @Min(1)
  version: number;
}

const TRANSITION_TARGETS = Object.values(WorkOrderStatus).filter(
  (status) => status !== 'SCHEDULED',
);

export class TransitionWorkOrderDto extends VersionedDto {
  @ApiProperty({
    enum: TRANSITION_TARGETS,
    description: 'Estado destino. Para agendar o reagendar: PUT /schedule',
  })
  @IsIn(TRANSITION_TARGETS)
  to: WorkOrderStatus;

  @OptionalText(REASON_MAX, {
    description: 'Obligatorio para pausar, pedir aprobación y cancelar',
  })
  reason?: string | null;

  @ApiPropertyOptional({
    type: NextMaintenanceDto,
    description:
      'Solo al finalizar, con el equipo identificado: cuándo conviene volver. Si el equipo ya tenía uno sugerido, lo reemplaza. La fecha tiene que ser futura',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => NextMaintenanceDto)
  nextMaintenance?: NextMaintenanceDto;
}

/** Un paso del checklist; se guarda solo, apenas se toca (plan, §8). */
export class UpdateChecklistItemDto {
  @ApiPropertyOptional({
    description:
      'Hecho o no. Repetir el mismo valor no cambia quién ni cuándo lo marcó',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  done?: boolean;

  @OptionalText(CHECKLIST_NOTE_MAX, {
    description: 'Ausente = sin cambios; vacío o null = sin nota',
  })
  note?: string | null;
}

export class MaterialLineDto {
  @RequiredText(20, { example: '2' })
  @NotContains(MATERIAL_SEPARATOR.trim(), {
    message: '$property no puede contener «·»',
  })
  @Matches(/^[^\n]*$/, { message: '$property debe ser una sola línea' })
  quantity: string;

  @RequiredText(200, { example: 'Filtro de aire' })
  @Matches(/^[^\n]*$/, { message: '$property debe ser una sola línea' })
  description: string;
}

/** Qué se hizo y con qué. Campo ausente = sin cambios. */
export class WorkReportDto {
  @OptionalText(RESULT_MAX, {
    description: 'Obligatorio para finalizar. Vacío o null = sin escribir',
  })
  resultSummary?: string | null;

  @ApiPropertyOptional({
    type: [MaterialLineDto],
    maxItems: MATERIALS_MAX_LINES,
    description: 'Reemplaza la lista completa; [] = sin materiales',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(MATERIALS_MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => MaterialLineDto)
  materials?: MaterialLineDto[];
}

/** El técnico identifica el equipo de una visita que no lo tenía. */
export class LinkEquipmentDto extends VersionedDto {
  @ApiProperty({ format: 'uuid', description: 'Equipo de la sede de la visita' })
  @IsDefined()
  @IsUUID()
  equipmentId: string;
}

export const WORK_ORDER_SORTS = ['recent', 'schedule'] as const;

/** `GET /work-orders`: los filtros se combinan entre sí. */
export class WorkOrderListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    enum: WorkOrderStatus,
    enumName: 'WorkOrderStatus',
    isArray: true,
    description: 'Uno o varios, separados por coma',
  })
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(7)
  @IsEnum(WorkOrderStatus, { each: true })
  status?: WorkOrderStatus[];

  @ApiPropertyOptional({ format: 'uuid', description: 'Membresía asignada' })
  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @ApiPropertyOptional({ description: 'true = solo las que no tienen técnico' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  unassigned?: boolean;

  @ApiPropertyOptional({
    example: '2026-12-17',
    description: 'Desde (incluido)',
  })
  @IsOptional()
  @LocalDate()
  dateFrom?: string;

  @ApiPropertyOptional({
    example: '2026-12-17',
    description: 'Hasta (incluido)',
  })
  @IsOptional()
  @LocalDate()
  dateTo?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  siteId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  equipmentId?: string;

  @ApiPropertyOptional({
    description: 'true = solo atrasadas: agendadas para un día que ya pasó',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  overdue?: boolean;

  @ApiPropertyOptional({
    enum: WORK_ORDER_SORTS,
    default: 'recent',
    description:
      'recent = número más alto primero; schedule = por día y horario',
  })
  @IsOptional()
  @IsIn(WORK_ORDER_SORTS)
  sort: (typeof WORK_ORDER_SORTS)[number] = 'recent';
}

export class EquipmentHistoryQueryDto extends PickType(PageQueryDto, [
  'page',
  'pageSize',
] as const) {}

// ---------------------------------------------------------------------------
// Respuestas
// ---------------------------------------------------------------------------

/** Una persona de la empresa (id de su membresía). */
export class WorkOrderPersonResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() displayName: string;
}

export class WorkOrderCustomerResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() displayName: string;
}

export class WorkOrderSiteResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ nullable: true, type: String }) name: string | null;
  @ApiProperty() streetAddress: string;
  @ApiProperty({ nullable: true, type: String }) addressDetails: string | null;
  @ApiProperty() locality: string;
  @ApiProperty({ type: WorkOrderCustomerResponse })
  customer: WorkOrderCustomerResponse;
}

export class WorkOrderEquipmentResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: EquipmentType, enumName: 'EquipmentType' })
  type: EquipmentType;
  @ApiProperty({ nullable: true, type: String }) brand: string | null;
  @ApiProperty({ nullable: true, type: String }) model: string | null;
  @ApiProperty({ nullable: true, type: String }) location: string | null;
}

/** Datos propios de la orden, comunes al listado, la ficha y el historial del equipo. */
export class WorkOrderBaseResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 42, description: 'Correlativo por empresa (#0042)' })
  number: number;
  @ApiProperty({ enum: WorkOrderStatus, enumName: 'WorkOrderStatus' })
  status: WorkOrderStatus;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Motivo del estado actual (pausa, aprobación, cancelación)',
  })
  statusReason: string | null;
  @ApiProperty({ enum: ServiceType, enumName: 'ServiceType' })
  serviceType: ServiceType;
  @ApiProperty({ enum: WorkOrderPriority, enumName: 'WorkOrderPriority' })
  priority: WorkOrderPriority;
  @ApiProperty() description: string;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-17' })
  scheduledDate: string | null;
  @ApiProperty({ nullable: true, type: String, example: '09:00' })
  windowStart: string | null;
  @ApiProperty({ nullable: true, type: String, example: '11:00' })
  windowEnd: string | null;
  @ApiProperty({ nullable: true, type: WorkOrderPersonResponse })
  assignee: WorkOrderPersonResponse | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
  })
  completedAt: Date | null;
}

export class WorkOrderSummaryResponse extends WorkOrderBaseResponse {
  @ApiProperty({
    description: 'Agendada para un día que ya pasó y nadie la empezó',
  })
  overdue: boolean;
  @ApiProperty({ type: WorkOrderSiteResponse }) site: WorkOrderSiteResponse;
  @ApiProperty({
    nullable: true,
    type: WorkOrderEquipmentResponse,
    description: 'null = por identificar',
  })
  equipment: WorkOrderEquipmentResponse | null;
  @ApiProperty({ example: 1 }) version: number;
}

export class WorkOrderPageResponse extends PageMeta {
  @ApiProperty({ type: [WorkOrderSummaryResponse] })
  items: WorkOrderSummaryResponse[];
}

export class WorkOrderCustomerDetailResponse extends WorkOrderCustomerResponse {
  @ApiProperty({ nullable: true, type: String }) contactName: string | null;
  @ApiProperty({ nullable: true, type: String }) contactPhone: string | null;
}

export class WorkOrderSiteDetailResponse extends OmitType(
  WorkOrderSiteResponse,
  ['customer'] as const,
) {
  @ApiProperty({ nullable: true, type: String }) province: string | null;
  @ApiProperty({ nullable: true, type: String }) postalCode: string | null;
  @ApiProperty({ nullable: true, type: String }) accessNotes: string | null;
  @ApiProperty({ type: WorkOrderCustomerDetailResponse })
  customer: WorkOrderCustomerDetailResponse;
}

export class WorkOrderEquipmentDetailResponse extends WorkOrderEquipmentResponse {
  @ApiProperty({ nullable: true, type: String }) serialNumber: string | null;
  @ApiProperty({ nullable: true, type: CapacityResponse })
  capacity: CapacityResponse | null;
}

export class MaterialLineResponse {
  @ApiProperty({ example: '2', description: 'Vacío si se cargó sin cantidad' })
  quantity: string;
  @ApiProperty({ example: 'Filtro de aire' }) description: string;
}

export class WorkReportResponse {
  @ApiProperty({ nullable: true, type: String }) resultSummary: string | null;
  @ApiProperty({ type: [MaterialLineResponse] })
  materials: MaterialLineResponse[];
}

export class ChecklistItemResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 1 }) position: number;
  @ApiProperty() label: string;
  @ApiProperty() required: boolean;
  @ApiProperty() done: boolean;
  @ApiProperty({ nullable: true, type: String }) note: string | null;
  @ApiProperty({ nullable: true, type: WorkOrderPersonResponse })
  doneBy: WorkOrderPersonResponse | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  doneAt: Date | null;
}

/** Antes y después de la agenda en un evento `SCHEDULE_CHANGED`. */
export class ScheduleSnapshot {
  @ApiProperty({ example: '2026-12-17' }) scheduledDate: string;
  @ApiProperty({ nullable: true, type: String }) windowStart: string | null;
  @ApiProperty({ nullable: true, type: String }) windowEnd: string | null;
}

/** Copia de los datos al momento del cambio; `null` = no había o quedó sin dato. */
export class WorkOrderEventChanges {
  @ApiProperty({ nullable: true, type: 'object', additionalProperties: true })
  from:
    | ScheduleSnapshot
    | WorkOrderPersonResponse
    | WorkOrderEquipmentResponse
    | null;
  @ApiProperty({ nullable: true, type: 'object', additionalProperties: true })
  to:
    | ScheduleSnapshot
    | WorkOrderPersonResponse
    | WorkOrderEquipmentResponse
    | null;
}

export class WorkOrderEventResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: WorkOrderEventKind, enumName: 'WorkOrderEventKind' })
  kind: WorkOrderEventKind;
  @ApiProperty({
    nullable: true,
    enum: WorkOrderStatus,
    enumName: 'WorkOrderStatus',
  })
  fromStatus: WorkOrderStatus | null;
  @ApiProperty({
    nullable: true,
    enum: WorkOrderStatus,
    enumName: 'WorkOrderStatus',
  })
  toStatus: WorkOrderStatus | null;
  @ApiProperty({ nullable: true, type: String }) reason: string | null;
  @ApiProperty({
    nullable: true,
    type: WorkOrderEventChanges,
    description:
      'Agenda, técnico o equipo, según `kind`; null en cambios de estado',
  })
  changes: WorkOrderEventChanges | null;
  @ApiProperty({ type: WorkOrderPersonResponse })
  actor: WorkOrderPersonResponse;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
}

export class AllowedTransitionResponse {
  @ApiProperty({ enum: WorkOrderStatus, enumName: 'WorkOrderStatus' })
  to: WorkOrderStatus;
  @ApiProperty() requiresReason: boolean;
}

/** Un mantenimiento vinculado a la orden. */
export class WorkOrderMaintenanceLinkResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: '2027-05-27' }) dueOn: string;
}

/** Ficha de la orden para la oficina. */
export class WorkOrderResponse extends OmitType(WorkOrderSummaryResponse, [
  'site',
  'equipment',
] as const) {
  @ApiProperty({ type: WorkOrderSiteDetailResponse })
  site: WorkOrderSiteDetailResponse;
  @ApiProperty({ nullable: true, type: WorkOrderEquipmentDetailResponse })
  equipment: WorkOrderEquipmentDetailResponse | null;
  @ApiProperty({ nullable: true, type: String }) resultSummary: string | null;
  @ApiProperty({ type: [MaterialLineResponse] })
  materials: MaterialLineResponse[];
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  startedAt: Date | null;
  @ApiProperty({ type: WorkOrderPersonResponse })
  createdBy: WorkOrderPersonResponse;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;
  @ApiProperty({ type: [ChecklistItemResponse] })
  checklist: ChecklistItemResponse[];
  @ApiProperty({
    type: [WorkOrderEventResponse],
    description: 'Historial, del más viejo al más nuevo',
  })
  events: WorkOrderEventResponse[];
  @ApiProperty({
    type: [AllowedTransitionResponse],
    description: 'Pasos posibles desde el estado actual para quien consulta',
  })
  allowedTransitions: AllowedTransitionResponse[];
  @ApiProperty({
    nullable: true,
    type: WorkOrderMaintenanceLinkResponse,
    description: 'Se creó al confirmar este mantenimiento («Desde mantenimiento»)',
  })
  fromMaintenancePlan: WorkOrderMaintenanceLinkResponse | null;
  @ApiProperty({
    nullable: true,
    type: WorkOrderMaintenanceLinkResponse,
    description:
      'Mantenimiento abierto del equipo: al finalizar, sugerir otra fecha lo reemplaza',
  })
  nextMaintenance: WorkOrderMaintenanceLinkResponse | null;
}

/** Una intervención en el historial de un equipo. */
export class EquipmentHistoryItemResponse extends WorkOrderBaseResponse {
  @ApiProperty({ nullable: true, type: String }) resultSummary: string | null;
  @ApiProperty({ type: [MaterialLineResponse] })
  materials: MaterialLineResponse[];
}

export class EquipmentHistoryPageResponse extends PageMeta {
  @ApiProperty({ type: [EquipmentHistoryItemResponse] })
  items: EquipmentHistoryItemResponse[];
}
