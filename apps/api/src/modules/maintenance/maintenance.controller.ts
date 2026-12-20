import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CustomersApi } from '../customers/business-api.decorators.js';
import {
  CurrentTenant,
  type TenantContext,
} from '../tenancy/tenant-context.js';
import {
  ConfirmMaintenanceDto,
  ConfirmMaintenanceResponse,
  DismissMaintenanceDto,
  EquipmentMaintenanceResponse,
  MaintenanceListQueryDto,
  MaintenanceListResponse,
  MaintenancePlanResponse,
  PlansResultResponse,
  ProposeMaintenanceDto,
  ProposeMaintenanceResponse,
  RecordContactDto,
  SiteMaintenanceResponse,
  UpdateMaintenancePlanDto,
} from './dto/maintenance.dto.js';
import { MaintenanceQueryService } from './maintenance-query.service.js';
import { MaintenanceService } from './maintenance.service.js';

const CHANGED =
  'MAINTENANCE_PLAN_CHANGED (otra persona lo cambió) o MAINTENANCE_PLAN_CLOSED (ya confirmado o descartado)';

/**
 * Próximo mantenimiento, para la oficina (Hito 4). El técnico solo lo sugiere
 * al finalizar su visita (`/my-visits/:id/transitions`).
 */
@ApiTags('maintenance')
@CustomersApi()
@Controller('maintenance-plans')
export class MaintenancePlansController {
  constructor(
    private readonly maintenance: MaintenanceService,
    private readonly queries: MaintenanceQueryService,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'Una pestaña del listado, agrupada por cliente y sede; búsqueda por cliente, teléfono, dirección o equipo',
  })
  @ApiOkResponse({ type: MaintenanceListResponse })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  list(
    @CurrentTenant() ctx: TenantContext,
    @Query() query: MaintenanceListQueryDto,
  ): Promise<MaintenanceListResponse> {
    return this.queries.list(ctx, query);
  }

  @Post()
  @ApiOperation({
    summary:
      'Sugiere el próximo mantenimiento de un equipo; si ya tiene uno abierto, le cambia la fecha',
  })
  @ApiCreatedResponse({ type: ProposeMaintenanceResponse })
  @ApiNotFoundResponse({ description: 'EQUIPMENT_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDATION_ERROR (fecha fuera de rango)',
  })
  propose(
    @CurrentTenant() ctx: TenantContext,
    @Body() dto: ProposeMaintenanceDto,
  ): Promise<ProposeMaintenanceResponse> {
    return this.maintenance.propose(ctx, dto);
  }

  @Get('sites/:siteId')
  @ApiOperation({
    summary:
      'Los abiertos de una sede, para contactar al cliente (los cercanos, y el resto para ofrecer)',
  })
  @ApiOkResponse({ type: SiteMaintenanceResponse })
  @ApiNotFoundResponse({ description: 'SITE_NOT_FOUND' })
  site(
    @CurrentTenant() ctx: TenantContext,
    @Param('siteId', ParseUUIDPipe) siteId: string,
  ): Promise<SiteMaintenanceResponse> {
    return this.queries.site(ctx, siteId);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Cambia fecha, intervalo o nota de un plan abierto',
  })
  @ApiOkResponse({ type: MaintenancePlanResponse })
  @ApiNotFoundResponse({ description: 'MAINTENANCE_PLAN_NOT_FOUND' })
  @ApiConflictResponse({ description: CHANGED })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  update(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMaintenancePlanDto,
  ): Promise<MaintenancePlanResponse> {
    return this.maintenance.update(ctx, id, dto);
  }

  @Post('contacts')
  @ApiOperation({
    summary:
      'Registra un contacto sin decisión del cliente (no contestó, volver a llamar) en planes de una sede',
  })
  @ApiCreatedResponse({ type: PlansResultResponse })
  @ApiNotFoundResponse({ description: 'MAINTENANCE_PLAN_NOT_FOUND' })
  @ApiConflictResponse({ description: CHANGED })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDATION_ERROR o PLANS_FROM_DIFFERENT_SITES',
  })
  recordContact(
    @CurrentTenant() ctx: TenantContext,
    @Body() dto: RecordContactDto,
  ): Promise<PlansResultResponse> {
    return this.maintenance.recordContact(ctx, dto);
  }

  @Post('confirm')
  @ApiOperation({
    summary:
      'El cliente aceptó: crea una orden de mantenimiento preventivo por plan, agendada si trae fecha y técnico',
  })
  @ApiCreatedResponse({ type: ConfirmMaintenanceResponse })
  @ApiNotFoundResponse({ description: 'MAINTENANCE_PLAN_NOT_FOUND' })
  @ApiConflictResponse({ description: CHANGED })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDATION_ERROR (incluye técnico inexistente) o PLANS_FROM_DIFFERENT_SITES',
  })
  confirm(
    @CurrentTenant() ctx: TenantContext,
    @Body() dto: ConfirmMaintenanceDto,
  ): Promise<ConfirmMaintenanceResponse> {
    return this.maintenance.confirm(ctx, dto);
  }

  @Post('dismiss')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Descarta planes de una sede con el motivo',
  })
  @ApiOkResponse({ type: PlansResultResponse })
  @ApiNotFoundResponse({ description: 'MAINTENANCE_PLAN_NOT_FOUND' })
  @ApiConflictResponse({ description: CHANGED })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDATION_ERROR o PLANS_FROM_DIFFERENT_SITES',
  })
  dismiss(
    @CurrentTenant() ctx: TenantContext,
    @Body() dto: DismissMaintenanceDto,
  ): Promise<PlansResultResponse> {
    return this.maintenance.dismiss(ctx, dto);
  }
}

/** El próximo mantenimiento en la ficha del equipo. */
@ApiTags('equipment')
@CustomersApi()
@Controller('equipment')
export class EquipmentMaintenanceController {
  constructor(private readonly queries: MaintenanceQueryService) {}

  @Get(':id/maintenance')
  @ApiOperation({
    summary:
      'El mantenimiento vigente del equipo, con sus contactos, y los anteriores',
  })
  @ApiOkResponse({ type: EquipmentMaintenanceResponse })
  @ApiNotFoundResponse({ description: 'EQUIPMENT_NOT_FOUND' })
  maintenance(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<EquipmentMaintenanceResponse> {
    return this.queries.equipment(ctx, id);
  }
}
