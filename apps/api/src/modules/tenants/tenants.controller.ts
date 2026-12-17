import { Body, Controller, Get, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { SESSION_COOKIE_DOC } from '../auth/session-policy.js';
import { CurrentTenant, RequireTenant, Roles, type TenantContext } from '../tenancy/tenant-context.js';
import {
  CurrentTenantResponse,
  TenantMemberResponse,
  UpdateMemberDto,
  UpdateTenantSettingsDto,
} from './dto/tenants.dto.js';
import { TenantsService } from './tenants.service.js';

@ApiTags('tenants')
@ApiCookieAuth(SESSION_COOKIE_DOC)
@ApiHeader({ name: 'X-Tenant', required: true, description: 'Slug de la empresa activa' })
@ApiBadRequestResponse({ description: 'TENANT_REQUIRED' })
@ApiNotFoundResponse({ description: 'TENANT_NOT_FOUND (no existe o no sos miembro)' })
@ApiForbiddenResponse({ description: 'TENANT_SUSPENDED o FORBIDDEN_ROLE' })
@RequireTenant()
@Controller('tenants/current')
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Get()
  @ApiOperation({ summary: 'Empresa activa, su identidad visual y tu rol' })
  @ApiOkResponse({ type: CurrentTenantResponse })
  current(@CurrentTenant() ctx: TenantContext): Promise<CurrentTenantResponse> {
    return this.tenants.current(ctx);
  }

  @Patch('settings')
  @Roles('OWNER')
  @ApiOperation({ summary: 'Actualiza nombre, color y contacto de la empresa (solo propietario)' })
  @ApiOkResponse({ type: CurrentTenantResponse })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  updateSettings(
    @CurrentTenant() ctx: TenantContext,
    @Body() dto: UpdateTenantSettingsDto,
  ): Promise<CurrentTenantResponse> {
    return this.tenants.updateSettings(ctx, dto);
  }

  @Get('members')
  @Roles('OWNER', 'COORDINATOR')
  @ApiOperation({ summary: 'Miembros de la empresa (propietario y coordinador)' })
  @ApiOkResponse({ type: [TenantMemberResponse] })
  members(@CurrentTenant() ctx: TenantContext): Promise<TenantMemberResponse[]> {
    return this.tenants.members(ctx);
  }

  @Patch('members/:id')
  @Roles('OWNER')
  @ApiOperation({ summary: 'Quita o devuelve el acceso de un miembro (solo propietario; no a otro propietario ni a uno mismo)' })
  @ApiOkResponse({ type: TenantMemberResponse })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  updateMember(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMemberDto,
  ): Promise<TenantMemberResponse> {
    return this.tenants.updateMember(ctx, id, dto);
  }
}
