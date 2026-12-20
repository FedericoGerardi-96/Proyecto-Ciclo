import { Module } from '@nestjs/common';
import {
  EquipmentMaintenanceController,
  MaintenancePlansController,
} from './maintenance.controller.js';
import { MaintenanceQueryService } from './maintenance-query.service.js';
import { MaintenanceService } from './maintenance.service.js';

/** Próximo mantenimiento (Hito 4). */
@Module({
  controllers: [MaintenancePlansController, EquipmentMaintenanceController],
  providers: [MaintenanceService, MaintenanceQueryService],
})
export class MaintenanceModule {}
