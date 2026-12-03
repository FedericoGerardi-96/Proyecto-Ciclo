import { Body, Controller, Get, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentTenant, type TenantContext } from '../tenancy/tenant-context.js';
import { CustomersApi } from './business-api.decorators.js';
import { SiteDetailResponse, UpdateSiteDto } from './dto/sites.dto.js';
import { SitesService } from './sites.service.js';

@ApiTags('customers')
@CustomersApi()
@Controller('sites')
export class SitesController {
  constructor(private readonly sites: SitesService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Sede con su cliente (equipos: GET /equipment?siteId=)' })
  @ApiOkResponse({ type: SiteDetailResponse })
  @ApiNotFoundResponse({ description: 'SITE_NOT_FOUND' })
  get(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string): Promise<SiteDetailResponse> {
    return this.sites.get(ctx, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita la sede (campo ausente = sin cambios; null borra un dato opcional)' })
  @ApiOkResponse({ type: SiteDetailResponse })
  @ApiNotFoundResponse({ description: 'SITE_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  update(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSiteDto,
  ): Promise<SiteDetailResponse> {
    return this.sites.update(ctx, id, dto);
  }
}
