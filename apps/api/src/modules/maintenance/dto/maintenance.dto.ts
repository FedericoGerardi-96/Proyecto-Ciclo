import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsUUID,
  Matches,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { OptionalText, RequiredText } from '../../../common/dto-fields.js';
import { PageMeta, PageQueryDto } from '../../../common/pagination.js';
import {
  CustomerType,
  MaintenanceContactChannel,
  MaintenanceContactOutcome,
  MaintenancePlanStatus,
  WorkOrderPriority,
  WorkOrderStatus,
} from '../../../generated/prisma/enums.js';
import {
  DESCRIPTION_MAX,
  WorkOrderEquipmentResponse,
  WorkOrderPersonResponse,
  WorkOrderSummaryResponse,
} from '../../work-orders/dto/work-orders.dto.js';
import {
  IntervalMonths,
  LocalDate,
  NextMaintenanceDto,
} from './next-maintenance.dto.js';

export { NextMaintenanceDto };

/** Iguales a los tipos de la base (`VARCHAR(500)`). */
export const PLAN_TEXT_MAX = 500;
/** Planes que se contactan, confirman o descartan juntos (una sede). */
export const MAX_PLANS_PER_ACTION = 20;

const LocalTime = () =>
  applyDecorators(
    ApiPropertyOptional({ nullable: true, type: String, example: '09:00' }),
    IsOptional(),
    Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
      message: '$property debe tener el formato HH:mm',
    }),
  );

// ---------------------------------------------------------------------------
// Entradas
// ---------------------------------------------------------------------------

/** Alta desde la ficha del equipo; si ya tiene uno abierto, le cambia la fecha. */
export class ProposeMaintenanceDto extends NextMaintenanceDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  equipmentId: string;

  @OptionalText(PLAN_TEXT_MAX, { description: 'Ausente = sin cambios' })
  note?: string | null;
}

/** Cambia fecha, intervalo o nota de un plan abierto (campo ausente = sin cambios). */
export class UpdateMaintenancePlanDto {
  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  version: number;

  @ApiPropertyOptional({ example: '2027-01-17' })
  @ValidateIf((_, value) => value !== undefined)
  @LocalDate()
  dueOn?: string;

  @IntervalMonths()
  intervalMonths?: number | null;

  @OptionalText(PLAN_TEXT_MAX)
  note?: string | null;
}

/** Un plan y la versión que la persona tenía en pantalla. */
export class PlanVersionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id: string;

  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  version: number;
}

/** Varios planes de una misma sede: se le escribe una vez al cliente. */
class PlansActionDto {
  @ApiProperty({
    type: [PlanVersionDto],
    minItems: 1,
    maxItems: MAX_PLANS_PER_ACTION,
    description: 'Planes abiertos de una misma sede',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_PLANS_PER_ACTION)
  @ValidateNested({ each: true })
  @Type(() => PlanVersionDto)
  plans: PlanVersionDto[];
}

/** Cómo y cuándo se habló con el cliente. */
export class ContactFieldsDto {
  @ApiProperty({
    enum: MaintenanceContactChannel,
    enumName: 'MaintenanceContactChannel',
  })
  @IsEnum(MaintenanceContactChannel)
  channel: MaintenanceContactChannel;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Cuándo fue; ausente = ahora. No puede ser futuro',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  contactedAt?: string;

  @OptionalText(PLAN_TEXT_MAX)
  note?: string | null;
}

export const OPEN_OUTCOMES = ['NO_ANSWER', 'CALL_BACK'] as const;

/** Contacto sin decisión del cliente: el plan queda «Contactado». */
export class RecordContactDto extends PlansActionDto {
  @ApiProperty({
    enum: OPEN_OUTCOMES,
    description:
      'Confirmó y No quiere se registran al confirmar o descartar (POST /confirm, /dismiss)',
  })
  @IsIn(OPEN_OUTCOMES)
  outcome: (typeof OPEN_OUTCOMES)[number];

  @ApiProperty({
    enum: MaintenanceContactChannel,
    enumName: 'MaintenanceContactChannel',
  })
  @IsEnum(MaintenanceContactChannel)
  channel: MaintenanceContactChannel;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Cuándo fue; ausente = ahora. No puede ser futuro',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  contactedAt?: string;

  @OptionalText(PLAN_TEXT_MAX)
  note?: string | null;
}

/**
 * El cliente aceptó: una orden de mantenimiento preventivo por plan, con la
 * misma agenda. Con fecha y técnico nacen agendadas; si falta alguno, sin agendar.
 */
export class ConfirmMaintenanceDto extends PlansActionDto {
  @RequiredText(DESCRIPTION_MAX, {
    example: 'Mantenimiento preventivo sugerido.',
  })
  description: string;

  @ApiPropertyOptional({
    enum: WorkOrderPriority,
    enumName: 'WorkOrderPriority',
    default: WorkOrderPriority.NORMAL,
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(WorkOrderPriority)
  priority?: WorkOrderPriority;

  @ApiPropertyOptional({ nullable: true, type: String, example: '2026-12-21' })
  @IsOptional()
  @LocalDate()
  scheduledDate?: string | null;

  @LocalTime()
  windowStart?: string | null;

  @LocalTime()
  windowEnd?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  @IsOptional()
  @IsUUID()
  assigneeId?: string | null;

  @ApiPropertyOptional({
    type: ContactFieldsDto,
    description:
      'Si la respuesta llegó por un contacto, queda registrado como «Confirmó»',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ContactFieldsDto)
  contact?: ContactFieldsDto;
}

/** No se va a hacer: queda en «Descartados» con el motivo. */
export class DismissMaintenanceDto extends PlansActionDto {
  @RequiredText(PLAN_TEXT_MAX, {
    example: 'Ya no tiene el equipo',
  })
  reason: string;

  @ApiPropertyOptional({
    type: ContactFieldsDto,
    description:
      'Si la respuesta llegó por un contacto, queda registrado como «No quiere»',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ContactFieldsDto)
  contact?: ContactFieldsDto;
}

export const MAINTENANCE_VIEWS = [
  'TO_CONTACT',
  'LATER',
  'CONFIRMED',
  'DISMISSED',
] as const;
export type MaintenanceView = (typeof MAINTENANCE_VIEWS)[number];

/** `GET /maintenance-plans`: una pestaña del listado, agrupado por sede. */
export class MaintenanceListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    enum: MAINTENANCE_VIEWS,
    default: 'TO_CONTACT',
    description:
      'TO_CONTACT = abiertos que vencen en 30 días o menos (o ya vencieron); LATER = abiertos más adelante',
  })
  @IsOptional()
  @IsIn(MAINTENANCE_VIEWS)
  view: MaintenanceView = 'TO_CONTACT';

  @ApiPropertyOptional({
    enum: ['OVERDUE', 'UPCOMING'],
    description: 'Solo en TO_CONTACT: solo vencidos o solo próximos',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value || undefined)
  @IsIn(['OVERDUE', 'UPCOMING'])
  timing?: 'OVERDUE' | 'UPCOMING';
}

// ---------------------------------------------------------------------------
// Respuestas
// ---------------------------------------------------------------------------

export class MaintenanceContactResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({
    enum: MaintenanceContactChannel,
    enumName: 'MaintenanceContactChannel',
  })
  channel: MaintenanceContactChannel;
  @ApiProperty({
    enum: MaintenanceContactOutcome,
    enumName: 'MaintenanceContactOutcome',
  })
  outcome: MaintenanceContactOutcome;
  @ApiProperty({ nullable: true, type: String }) note: string | null;
  @ApiProperty({ format: 'date-time' }) contactedAt: Date;
  @ApiProperty({ type: WorkOrderPersonResponse })
  contactedBy: WorkOrderPersonResponse;
}

/** Una orden vinculada (la creada al confirmar, o una abierta del equipo). */
export class PlanWorkOrderResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 8 }) number: number;
  @ApiProperty({ enum: WorkOrderStatus, enumName: 'WorkOrderStatus' })
  status: WorkOrderStatus;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-18' })
  scheduledDate: string | null;
  @ApiProperty({ nullable: true, type: String, example: '08:30' })
  windowStart: string | null;
  @ApiProperty({ nullable: true, type: String, example: '12:00' })
  windowEnd: string | null;
  @ApiProperty({ nullable: true, type: WorkOrderPersonResponse })
  assignee: WorkOrderPersonResponse | null;
}

export class PlanSourceOrderResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 1 }) number: number;
}

export const PLAN_ACTIONS = ['CONTACT', 'CONFIRM', 'RESCHEDULE', 'DISMISS'];

export class MaintenancePlanResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({
    enum: MaintenancePlanStatus,
    enumName: 'MaintenancePlanStatus',
  })
  status: MaintenancePlanStatus;
  @ApiProperty({ example: '2027-05-27' }) dueOn: string;
  @ApiProperty({ nullable: true, type: Number, example: 6 })
  intervalMonths: number | null;
  @ApiProperty({
    nullable: true,
    enum: ['OVERDUE', 'UPCOMING', 'LATER'],
    description:
      'Calculado con el día de la empresa; null si ya está confirmado o descartado',
  })
  timing: 'OVERDUE' | 'UPCOMING' | 'LATER' | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    example: -17,
    description: 'Días hasta la fecha (negativo = vencido hace tantos días)',
  })
  daysUntil: number | null;
  @ApiProperty({ nullable: true, type: String }) note: string | null;
  @ApiProperty({ type: WorkOrderEquipmentResponse })
  equipment: WorkOrderEquipmentResponse;
  @ApiProperty({
    nullable: true,
    type: PlanSourceOrderResponse,
    description:
      'La visita al final de la cual se sugirió; null = cargado a mano',
  })
  sourceWorkOrder: PlanSourceOrderResponse | null;
  @ApiProperty({ type: WorkOrderPersonResponse })
  createdBy: WorkOrderPersonResponse;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({
    nullable: true,
    type: PlanWorkOrderResponse,
    description: 'La orden creada al confirmar',
  })
  confirmedWorkOrder: PlanWorkOrderResponse | null;
  @ApiProperty({ nullable: true, type: String }) dismissReason: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  closedAt: Date | null;
  @ApiProperty({ nullable: true, type: WorkOrderPersonResponse })
  closedBy: WorkOrderPersonResponse | null;
  @ApiProperty({ nullable: true, type: MaintenanceContactResponse })
  lastContact: MaintenanceContactResponse | null;
  @ApiProperty({
    nullable: true,
    type: PlanWorkOrderResponse,
    description:
      'Solo en planes abiertos: el equipo ya tiene una orden sin finalizar ni cancelar',
  })
  openWorkOrder: PlanWorkOrderResponse | null;
  @ApiProperty({ enum: PLAN_ACTIONS, isArray: true })
  allowedActions: string[];
  @ApiProperty({ example: 1 }) version: number;
}

/** Plan con todos sus contactos (ficha del equipo). */
export class MaintenancePlanDetailResponse extends MaintenancePlanResponse {
  @ApiProperty({
    type: [MaintenanceContactResponse],
    description: 'Del más nuevo al más viejo',
  })
  contacts: MaintenanceContactResponse[];
}

export class MaintenanceCustomerResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: CustomerType, enumName: 'CustomerType' })
  type: CustomerType;
  @ApiProperty() displayName: string;
  @ApiProperty({ nullable: true, type: String }) contactName: string | null;
  @ApiProperty({ nullable: true, type: String }) contactPhone: string | null;
}

export class MaintenanceSiteResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ nullable: true, type: String }) name: string | null;
  @ApiProperty() streetAddress: string;
  @ApiProperty({ nullable: true, type: String }) addressDetails: string | null;
  @ApiProperty() locality: string;
}

/** Un cliente en una sede: se le escribe una vez por todos sus equipos. */
export class MaintenanceGroupResponse {
  @ApiProperty({ type: MaintenanceSiteResponse })
  site: MaintenanceSiteResponse;
  @ApiProperty({ type: MaintenanceCustomerResponse })
  customer: MaintenanceCustomerResponse;
  @ApiProperty({
    type: [MaintenancePlanResponse],
    description: 'Los de esta pestaña, por fecha',
  })
  plans: MaintenancePlanResponse[];
  @ApiProperty({
    type: [MaintenancePlanResponse],
    description:
      'Otros planes abiertos de la sede, para ofrecer en la misma visita (solo en pestañas abiertas)',
  })
  offer: MaintenancePlanResponse[];
  @ApiProperty({
    nullable: true,
    type: MaintenanceContactResponse,
    description: 'El último contacto con la sede, de cualquiera de sus planes',
  })
  lastContact: MaintenanceContactResponse | null;
  @ApiProperty({
    description:
      'Hubo un contacto en los últimos 3 días: avisar antes de escribir',
  })
  recentContact: boolean;
}

export class MaintenanceCountsResponse {
  @ApiProperty({ example: 3 }) toContact: number;
  @ApiProperty({ example: 1, description: 'De «toContact», los vencidos' })
  toContactOverdue: number;
  @ApiProperty({ example: 1 }) later: number;
  @ApiProperty({ example: 1 }) confirmed: number;
  @ApiProperty({ example: 1 }) dismissed: number;
}

export class MaintenanceNextResponse {
  @ApiProperty({ example: '2027-05-27' }) dueOn: string;
  @ApiProperty({ type: WorkOrderEquipmentResponse })
  equipment: WorkOrderEquipmentResponse;
  @ApiProperty() customerName: string;
}

export class MaintenanceListResponse extends PageMeta {
  @ApiProperty({ example: '2026-12-17', description: 'Día de la empresa' })
  today: string;
  @ApiProperty({ type: MaintenanceCountsResponse })
  counts: MaintenanceCountsResponse;
  @ApiProperty({
    type: [MaintenanceGroupResponse],
    description: '`total` cuenta grupos (sedes); `plansTotal`, equipos',
  })
  items: MaintenanceGroupResponse[];
  @ApiProperty({ example: 3 }) plansTotal: number;
  @ApiProperty({
    nullable: true,
    type: MaintenanceNextResponse,
    description:
      'El próximo abierto que vence en más de 30 días (estado vacío)',
  })
  nextLater: MaintenanceNextResponse | null;
}

export class SiteMaintenanceResponse {
  @ApiProperty({ example: '2026-12-17' }) today: string;
  @ApiProperty({
    type: MaintenanceGroupResponse,
    description:
      'En `plans`, los abiertos que vencen en 30 días o menos (todos, si ninguno); el resto en `offer`',
  })
  group: MaintenanceGroupResponse;
}

export class EquipmentMaintenanceResponse {
  @ApiProperty({ example: '2026-12-17' }) today: string;
  @ApiProperty({
    nullable: true,
    type: MaintenancePlanDetailResponse,
    description:
      'El abierto, o el confirmado cuya orden todavía no se cerró; null = sin mantenimiento sugerido',
  })
  current: MaintenancePlanDetailResponse | null;
  @ApiProperty({
    type: [MaintenancePlanResponse],
    description:
      'Anteriores (confirmados y descartados), los más nuevos primero',
  })
  previous: MaintenancePlanResponse[];
}

export class ProposeMaintenanceResponse {
  @ApiProperty({ type: MaintenancePlanResponse })
  plan: MaintenancePlanResponse;
  @ApiProperty({
    nullable: true,
    type: String,
    example: '2027-02-17',
    description: 'Si el equipo ya tenía uno abierto: la fecha que se reemplazó',
  })
  replacedDueOn: string | null;
}

export class PlansResultResponse {
  @ApiProperty({ type: [MaintenancePlanResponse] })
  plans: MaintenancePlanResponse[];
}

export class ConfirmMaintenanceResponse extends PlansResultResponse {
  @ApiProperty({
    type: [WorkOrderSummaryResponse],
    description: 'Una orden nueva por plan, en el mismo orden',
  })
  workOrders: WorkOrderSummaryResponse[];
}
