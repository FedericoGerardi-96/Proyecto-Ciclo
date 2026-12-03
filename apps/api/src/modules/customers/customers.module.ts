import { Module } from '@nestjs/common';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';
import { SitesController } from './sites.controller.js';
import { SitesService } from './sites.service.js';

/** Clientes y sus sedes (Hito 2). */
@Module({
  controllers: [CustomersController, SitesController],
  providers: [CustomersService, SitesService],
})
export class CustomersModule {}
