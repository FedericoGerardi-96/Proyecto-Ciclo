import { Module } from '@nestjs/common';
import { EquipmentController } from './equipment.controller.js';
import { EquipmentService } from './equipment.service.js';

/** Equipos instalados en las sedes de los clientes (Hito 2). */
@Module({
  controllers: [EquipmentController],
  providers: [EquipmentService],
})
export class EquipmentModule {}
