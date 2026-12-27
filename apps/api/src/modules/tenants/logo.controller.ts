import { Controller, Delete, Get, Put, Req, StreamableFile } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiProduces,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { SESSION_COOKIE_DOC } from '../auth/session-policy.js';
import { CurrentTenant, RequireTenant, Roles, type TenantContext } from '../tenancy/tenant-context.js';
import { CurrentTenantResponse } from './dto/tenants.dto.js';
import { LOGO_CONTENT_TYPES } from './logo-image.js';
import { LogoService } from './logo.service.js';
import { TenantsService } from './tenants.service.js';

@ApiTags('tenants')
@ApiCookieAuth(SESSION_COOKIE_DOC)
@ApiHeader({ name: 'X-Tenant', required: true, description: 'Slug de la empresa activa' })
@ApiBadRequestResponse({ description: 'TENANT_REQUIRED' })
@ApiNotFoundResponse({ description: 'TENANT_NOT_FOUND o LOGO_NOT_FOUND' })
@ApiForbiddenResponse({ description: 'TENANT_SUSPENDED o FORBIDDEN_ROLE' })
@RequireTenant()
@Controller('tenants/current/logo')
export class LogoController {
  constructor(
    private readonly logo: LogoService,
    private readonly tenants: TenantsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Imagen del logo de la empresa activa (cualquier miembro)' })
  @ApiProduces(...LOGO_CONTENT_TYPES)
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  async read(@CurrentTenant() ctx: TenantContext): Promise<StreamableFile> {
    const { content, contentType } = await this.logo.read(ctx);
    return new StreamableFile(content, { type: contentType, length: content.byteLength });
  }

  @Put()
  @Roles('OWNER')
  @ApiOperation({ summary: 'Sube o reemplaza el logo: la imagen va tal cual en el cuerpo (solo propietario)' })
  @ApiConsumes(...LOGO_CONTENT_TYPES)
  @ApiBody({ schema: { type: 'string', format: 'binary' } })
  @ApiOkResponse({ type: CurrentTenantResponse })
  @ApiPayloadTooLargeResponse({ description: 'PAYLOAD_TOO_LARGE (más de 512 KB)' })
  @ApiUnprocessableEntityResponse({ description: 'LOGO_INVALID o LOGO_TOO_LARGE (más de 1024 px de lado)' })
  async replace(@CurrentTenant() ctx: TenantContext, @Req() req: Request): Promise<CurrentTenantResponse> {
    await this.logo.replace(ctx, req.body);
    return this.tenants.current(ctx);
  }

  @Delete()
  @Roles('OWNER')
  @ApiOperation({ summary: 'Quita el logo: vuelven las iniciales (solo propietario)' })
  @ApiOkResponse({ type: CurrentTenantResponse })
  async remove(@CurrentTenant() ctx: TenantContext): Promise<CurrentTenantResponse> {
    await this.logo.remove(ctx);
    return this.tenants.current(ctx);
  }
}
