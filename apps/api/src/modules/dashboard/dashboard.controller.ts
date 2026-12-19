import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CustomersApi } from '../customers/business-api.decorators.js';
import {
  CurrentTenant,
  type TenantContext,
} from '../tenancy/tenant-context.js';
import { DashboardResponse } from './dashboard.dto.js';
import { DashboardService } from './dashboard.service.js';

/** Inicio de la oficina. El técnico usa `/my-visits`. */
@ApiTags('dashboard')
@CustomersApi()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @ApiOperation({
    summary:
      'Números del día y de la semana, y los clientes a los que conviene escribirles',
  })
  @ApiOkResponse({ type: DashboardResponse })
  get(@CurrentTenant() ctx: TenantContext): Promise<DashboardResponse> {
    return this.dashboard.get(ctx);
  }
}
