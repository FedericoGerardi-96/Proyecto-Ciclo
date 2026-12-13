import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { SESSION_COOKIE_DOC } from '../auth/session-policy.js';
import {
  CurrentTenant,
  Roles,
  type TenantContext,
} from '../tenancy/tenant-context.js';
import {
  SiteEquipmentResponse,
  VisitHistoryPageResponse,
  VisitHistoryQueryDto,
  VisitListResponse,
  VisitResponse,
} from './dto/visits.dto.js';
import {
  ChecklistItemResponse,
  LinkEquipmentDto,
  TransitionWorkOrderDto,
  UpdateChecklistItemDto,
  WorkReportDto,
  WorkReportResponse,
} from './dto/work-orders.dto.js';
import { VisitsService } from './visits.service.js';

const NOT_MINE =
  'WORK_ORDER_NOT_FOUND: no existe, es de otra empresa, de otra persona o se la reasignaron';

/**
 * Visitas de quien está logueado: cualquier rol, solo las que tiene asignadas.
 * Las mismas operaciones de trabajo existen para la oficina en `/work-orders`.
 */
@ApiTags('my-visits')
@Roles('OWNER', 'COORDINATOR', 'TECHNICIAN')
@ApiCookieAuth(SESSION_COOKIE_DOC)
@ApiHeader({
  name: 'X-Tenant',
  required: true,
  description: 'Slug de la empresa activa',
})
@ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
@ApiBadRequestResponse({
  description: 'TENANT_REQUIRED, o un id que no es UUID',
})
@ApiForbiddenResponse({
  description:
    'TENANT_SUSPENDED, o TRANSITION_NOT_ALLOWED (lo hace la oficina)',
})
@Controller('my-visits')
export class VisitsController {
  constructor(private readonly visits: VisitsService) {}

  @Get()
  @ApiOperation({
    summary:
      'Visitas abiertas asignadas a mí, por día y horario (la app arma Hoy, Pendientes y Próximas)',
  })
  @ApiOkResponse({ type: VisitListResponse })
  list(@CurrentTenant() ctx: TenantContext): Promise<VisitListResponse> {
    return this.visits.list(ctx);
  }

  @Get('history')
  @ApiOperation({
    summary: 'Mis visitas finalizadas y canceladas, las más nuevas primero',
  })
  @ApiOkResponse({ type: VisitHistoryPageResponse })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  history(
    @CurrentTenant() ctx: TenantContext,
    @Query() query: VisitHistoryQueryDto,
  ): Promise<VisitHistoryPageResponse> {
    return this.visits.history(ctx, query);
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Ficha de la visita: cómo llegar, qué hacer, el equipo y sus últimas intervenciones, y los pasos',
  })
  @ApiOkResponse({ type: VisitResponse })
  @ApiNotFoundResponse({ description: NOT_MINE })
  get(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<VisitResponse> {
    return this.visits.get(ctx, id);
  }

  @Post(':id/transitions')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Empezar, pausar, retomar, pedir aprobación o finalizar (cancelar y agendar son de la oficina)',
  })
  @ApiOkResponse({ type: VisitResponse })
  @ApiNotFoundResponse({ description: NOT_MINE })
  @ApiConflictResponse({
    description: 'WORK_ORDER_CHANGED o INVALID_TRANSITION',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDATION_ERROR (incluye motivo faltante), CHECKLIST_INCOMPLETE o RESULT_REQUIRED',
  })
  transition(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionWorkOrderDto,
  ): Promise<VisitResponse> {
    return this.visits.transition(ctx, id, dto);
  }

  @Put(':id/checklist/:itemId')
  @ApiOperation({
    summary:
      'Marca, desmarca o anota un paso. Idempotente: se puede reintentar sin riesgo',
  })
  @ApiOkResponse({ type: ChecklistItemResponse })
  @ApiNotFoundResponse({
    description: `${NOT_MINE}; CHECKLIST_ITEM_NOT_FOUND`,
  })
  @ApiConflictResponse({ description: 'WORK_NOT_STARTED o WORK_ORDER_CLOSED' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  updateChecklistItem(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateChecklistItemDto,
  ): Promise<ChecklistItemResponse> {
    return this.visits.updateChecklistItem(ctx, id, itemId, dto);
  }

  @Put(':id/report')
  @ApiOperation({
    summary:
      'Guarda qué se hizo y los materiales (campo ausente = sin cambios). Idempotente',
  })
  @ApiOkResponse({ type: WorkReportResponse })
  @ApiNotFoundResponse({ description: NOT_MINE })
  @ApiConflictResponse({ description: 'WORK_NOT_STARTED o WORK_ORDER_CLOSED' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  saveReport(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WorkReportDto,
  ): Promise<WorkReportResponse> {
    return this.visits.saveReport(ctx, id, dto);
  }

  @Get(':id/site-equipment')
  @ApiOperation({
    summary:
      'Equipos de la sede, para identificar el de una visita «por identificar»',
  })
  @ApiOkResponse({ type: [SiteEquipmentResponse] })
  @ApiNotFoundResponse({ description: NOT_MINE })
  @ApiConflictResponse({
    description: 'WORK_ORDER_HAS_EQUIPMENT o WORK_ORDER_CLOSED',
  })
  siteEquipment(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SiteEquipmentResponse[]> {
    return this.visits.siteEquipment(ctx, id);
  }

  @Put(':id/equipment')
  @ApiOperation({
    summary:
      'Identifica el equipo de una visita que no lo tenía (no reemplaza uno elegido por la oficina)',
  })
  @ApiOkResponse({ type: VisitResponse })
  @ApiNotFoundResponse({ description: NOT_MINE })
  @ApiConflictResponse({
    description:
      'WORK_ORDER_CHANGED, WORK_ORDER_HAS_EQUIPMENT o WORK_ORDER_CLOSED',
  })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDATION_ERROR (incluye un equipo de otra sede)',
  })
  linkEquipment(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LinkEquipmentDto,
  ): Promise<VisitResponse> {
    return this.visits.linkEquipment(ctx, id, dto);
  }
}
