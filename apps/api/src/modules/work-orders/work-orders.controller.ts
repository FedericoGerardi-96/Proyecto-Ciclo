import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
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
  ChecklistItemResponse,
  CreateWorkOrderDto,
  EquipmentHistoryPageResponse,
  EquipmentHistoryQueryDto,
  ScheduleWorkOrderDto,
  TransitionWorkOrderDto,
  UpdateChecklistItemDto,
  UpdateWorkOrderDto,
  WorkOrderListQueryDto,
  WorkOrderPageResponse,
  WorkOrderResponse,
  WorkReportDto,
  WorkReportResponse,
} from './dto/work-orders.dto.js';
import { WorkOrdersQueryService } from './work-orders-query.service.js';
import { WorkOrdersService } from './work-orders.service.js';

/** Órdenes para la oficina. Quien hace la visita usa `/my-visits`. */
@ApiTags('work-orders')
@CustomersApi()
@Controller('work-orders')
export class WorkOrdersController {
  constructor(
    private readonly workOrders: WorkOrdersService,
    private readonly queries: WorkOrdersQueryService,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'Órdenes con filtros combinables; búsqueda por número («#42» exacto), cliente, teléfono o dirección',
  })
  @ApiOkResponse({ type: WorkOrderPageResponse })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  list(
    @CurrentTenant() ctx: TenantContext,
    @Query() query: WorkOrderListQueryDto,
  ): Promise<WorkOrderPageResponse> {
    return this.queries.list(ctx, query);
  }

  @Post()
  @ApiOperation({
    summary:
      'Alta de orden: agendada si trae fecha y técnico; si no, sin agendar',
  })
  @ApiCreatedResponse({ type: WorkOrderResponse })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDATION_ERROR (incluye sede, equipo o persona que no existen en la empresa)',
  })
  create(
    @CurrentTenant() ctx: TenantContext,
    @Body() dto: CreateWorkOrderDto,
  ): Promise<WorkOrderResponse> {
    return this.workOrders.create(ctx, dto);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ficha de la orden: visita, checklist, historial y pasos posibles',
  })
  @ApiOkResponse({ type: WorkOrderResponse })
  @ApiNotFoundResponse({ description: 'WORK_ORDER_NOT_FOUND' })
  get(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<WorkOrderResponse> {
    return this.queries.get(ctx, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Edita los datos del trabajo (campo ausente = sin cambios). La agenda va por PUT /schedule',
  })
  @ApiOkResponse({ type: WorkOrderResponse })
  @ApiNotFoundResponse({ description: 'WORK_ORDER_NOT_FOUND' })
  @ApiConflictResponse({
    description: 'WORK_ORDER_CHANGED, WORK_ORDER_CLOSED o WORK_ORDER_STARTED',
  })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  update(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWorkOrderDto,
  ): Promise<WorkOrderResponse> {
    return this.workOrders.update(ctx, id, dto);
  }

  @Put(':id/schedule')
  @ApiOperation({
    summary:
      'Agenda, reprograma o reasigna: reemplaza fecha, horario y técnico',
  })
  @ApiOkResponse({ type: WorkOrderResponse })
  @ApiNotFoundResponse({ description: 'WORK_ORDER_NOT_FOUND' })
  @ApiConflictResponse({
    description:
      'WORK_ORDER_CHANGED, WORK_ORDER_CLOSED o INVALID_TRANSITION (en curso: primero hay que pausarla)',
  })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDATION_ERROR o SCHEDULE_REQUIRED',
  })
  schedule(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ScheduleWorkOrderDto,
  ): Promise<WorkOrderResponse> {
    return this.workOrders.schedule(ctx, id, dto);
  }

  @Post(':id/transitions')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Cambia el estado: empezar, pausar, pedir aprobación, finalizar, cancelar o quitar de la agenda',
  })
  @ApiOkResponse({ type: WorkOrderResponse })
  @ApiNotFoundResponse({ description: 'WORK_ORDER_NOT_FOUND' })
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
  ): Promise<WorkOrderResponse> {
    return this.workOrders.transition(ctx, id, dto);
  }

  @Put(':id/checklist/:itemId')
  @ApiOperation({
    summary:
      'Marca, desmarca o anota un paso del checklist (con la visita empezada)',
  })
  @ApiOkResponse({ type: ChecklistItemResponse })
  @ApiNotFoundResponse({
    description: 'WORK_ORDER_NOT_FOUND o CHECKLIST_ITEM_NOT_FOUND',
  })
  @ApiConflictResponse({ description: 'WORK_NOT_STARTED o WORK_ORDER_CLOSED' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  updateChecklistItem(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateChecklistItemDto,
  ): Promise<ChecklistItemResponse> {
    return this.workOrders.updateChecklistItem(ctx, id, itemId, dto);
  }

  @Put(':id/report')
  @ApiOperation({
    summary:
      'Guarda qué se hizo y los materiales (campo ausente = sin cambios, con la visita empezada)',
  })
  @ApiOkResponse({ type: WorkReportResponse })
  @ApiNotFoundResponse({ description: 'WORK_ORDER_NOT_FOUND' })
  @ApiConflictResponse({ description: 'WORK_NOT_STARTED o WORK_ORDER_CLOSED' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  saveReport(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WorkReportDto,
  ): Promise<WorkReportResponse> {
    return this.workOrders.saveReport(ctx, id, dto);
  }
}

/** Historial de servicio de un equipo (sus órdenes). */
@ApiTags('equipment')
@CustomersApi()
@Controller('equipment')
export class EquipmentHistoryController {
  constructor(private readonly queries: WorkOrdersQueryService) {}

  @Get(':id/history')
  @ApiOperation({ summary: 'Órdenes del equipo, las más nuevas primero' })
  @ApiOkResponse({ type: EquipmentHistoryPageResponse })
  @ApiNotFoundResponse({ description: 'EQUIPMENT_NOT_FOUND' })
  history(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: EquipmentHistoryQueryDto,
  ): Promise<EquipmentHistoryPageResponse> {
    return this.queries.equipmentHistory(ctx, id, query);
  }
}
