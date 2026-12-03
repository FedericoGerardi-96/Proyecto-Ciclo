import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CustomersApi } from '../customers/business-api.decorators.js';
import { CurrentTenant, type TenantContext } from '../tenancy/tenant-context.js';
import {
  CreateEquipmentDto,
  EquipmentListQueryDto,
  EquipmentPageResponse,
  EquipmentResponse,
  UpdateEquipmentDto,
} from './dto/equipment.dto.js';
import { EquipmentService } from './equipment.service.js';

@ApiTags('equipment')
@CustomersApi()
@Controller('equipment')
export class EquipmentController {
  constructor(private readonly equipment: EquipmentService) {}

  @Get()
  @ApiOperation({
    summary: 'Equipos, más recientes primero; filtros por sede, cliente o tipo y búsqueda por equipo, sede o cliente',
  })
  @ApiOkResponse({ type: EquipmentPageResponse })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR (filtros, página o búsqueda inválidos)' })
  list(@CurrentTenant() ctx: TenantContext, @Query() query: EquipmentListQueryDto): Promise<EquipmentPageResponse> {
    return this.equipment.list(ctx, query);
  }

  @Post()
  @ApiOperation({ summary: 'Alta de equipo en una sede (solo el tipo es obligatorio)' })
  @ApiCreatedResponse({ type: EquipmentResponse })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR (incluida una sede que no existe en la empresa)' })
  create(@CurrentTenant() ctx: TenantContext, @Body() dto: CreateEquipmentDto): Promise<EquipmentResponse> {
    return this.equipment.create(ctx, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Ficha del equipo con su sede y cliente' })
  @ApiOkResponse({ type: EquipmentResponse })
  @ApiNotFoundResponse({ description: 'EQUIPMENT_NOT_FOUND' })
  get(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string): Promise<EquipmentResponse> {
    return this.equipment.get(ctx, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita el equipo o lo mueve a otra sede (campo ausente = sin cambios; null borra)' })
  @ApiOkResponse({ type: EquipmentResponse })
  @ApiNotFoundResponse({ description: 'EQUIPMENT_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR (incluida una sede que no existe en la empresa)' })
  update(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEquipmentDto,
  ): Promise<EquipmentResponse> {
    return this.equipment.update(ctx, id, dto);
  }
}
