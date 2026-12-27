import { Module } from '@nestjs/common';
import { LogoController } from './logo.controller.js';
import { LogoService } from './logo.service.js';
import { TenantsController } from './tenants.controller.js';
import { TenantsService } from './tenants.service.js';

@Module({
  controllers: [TenantsController, LogoController],
  providers: [TenantsService, LogoService],
})
export class TenantsModule {}
