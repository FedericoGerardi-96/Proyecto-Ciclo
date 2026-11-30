import { Module } from '@nestjs/common';
import { TenantGuard } from './tenant.guard.js';

/** Infraestructura de contexto de empresa (ADR-004), usada por todos los módulos de negocio. */
@Module({
  providers: [TenantGuard],
  exports: [TenantGuard],
})
export class TenancyModule {}
