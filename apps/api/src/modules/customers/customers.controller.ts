import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { PageQueryDto } from '../../common/pagination.js';
import { CurrentTenant, type TenantContext } from '../tenancy/tenant-context.js';
import { CustomersApi } from './business-api.decorators.js';
import { CustomersService } from './customers.service.js';
import {
  CreateCustomerDto,
  CustomerPageResponse,
  CustomerResponse,
  UpdateCustomerDto,
} from './dto/customers.dto.js';
import { CreateSiteDto, SiteResponse } from './dto/sites.dto.js';

@ApiTags('customers')
@CustomersApi()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @ApiOperation({ summary: 'Clientes, por nombre; búsqueda por nombre, contacto o dirección de sus sedes' })
  @ApiOkResponse({ type: CustomerPageResponse })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR (página o búsqueda inválidas)' })
  list(@CurrentTenant() ctx: TenantContext, @Query() query: PageQueryDto): Promise<CustomerPageResponse> {
    return this.customers.list(ctx, query);
  }

  @Post()
  @ApiOperation({ summary: 'Alta de cliente, opcionalmente con su primera sede' })
  @ApiCreatedResponse({ type: CustomerResponse })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  create(@CurrentTenant() ctx: TenantContext, @Body() dto: CreateCustomerDto): Promise<CustomerResponse> {
    return this.customers.create(ctx, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Ficha del cliente con sus sedes' })
  @ApiOkResponse({ type: CustomerResponse })
  @ApiNotFoundResponse({ description: 'CUSTOMER_NOT_FOUND' })
  get(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string): Promise<CustomerResponse> {
    return this.customers.get(ctx, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita datos del cliente (campo ausente = sin cambios; null borra un dato opcional)' })
  @ApiOkResponse({ type: CustomerResponse })
  @ApiNotFoundResponse({ description: 'CUSTOMER_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  update(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerDto,
  ): Promise<CustomerResponse> {
    return this.customers.update(ctx, id, dto);
  }

  @Post(':id/sites')
  @ApiOperation({ summary: 'Agrega una sede (domicilio) al cliente' })
  @ApiCreatedResponse({ type: SiteResponse })
  @ApiNotFoundResponse({ description: 'CUSTOMER_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  addSite(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateSiteDto,
  ): Promise<SiteResponse> {
    return this.customers.addSite(ctx, id, dto);
  }
}
