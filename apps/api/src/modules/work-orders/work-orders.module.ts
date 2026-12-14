import { Module } from '@nestjs/common';
import {
  EquipmentHistoryController,
  WorkOrdersController,
} from './work-orders.controller.js';
import { VisitsController } from './visits.controller.js';
import { VisitsService } from './visits.service.js';
import { WorkOrdersQueryService } from './work-orders-query.service.js';
import { WorkOrdersService } from './work-orders.service.js';

/** Órdenes de trabajo (Hito 3). */
@Module({
  controllers: [
    WorkOrdersController,
    EquipmentHistoryController,
    VisitsController,
  ],
  providers: [WorkOrdersService, WorkOrdersQueryService, VisitsService],
})
export class WorkOrdersModule {}
