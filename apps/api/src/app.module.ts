import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { OriginGuard } from './common/origin.guard.js';
import { AppConfig } from './config/app-config.service.js';
import { ConfigModule } from './config/config.module.js';
import { AUTH_RATE_LIMIT_KEY } from './modules/auth/auth.decorators.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CustomersModule } from './modules/customers/customers.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { EquipmentModule } from './modules/equipment/equipment.module.js';
import { SessionAuthGuard } from './modules/auth/session-auth.guard.js';
import { HealthModule } from './modules/health/health.module.js';
import { InvitationsModule } from './modules/invitations/invitations.module.js';
import { MaintenanceModule } from './modules/maintenance/maintenance.module.js';
import { TenancyModule } from './modules/tenancy/tenancy.module.js';
import { TenantGuard } from './modules/tenancy/tenant.guard.js';
import { TenantsModule } from './modules/tenants/tenants.module.js';
import { WorkOrdersModule } from './modules/work-orders/work-orders.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

const MINUTE = 60_000;

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    // Almacenamiento en memoria: válido con una sola instancia de la API.
    // Al escalar horizontalmente hay que moverlo a un store compartido.
    ThrottlerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        errorMessage: 'Demasiados intentos. Esperá un minuto y volvé a intentar.',
        throttlers: [
          { name: 'default', ttl: MINUTE, limit: 300 },
          {
            name: 'auth',
            ttl: MINUTE,
            limit: config.authRateLimitPerMinute,
            // Solo cuenta en rutas marcadas con @AuthRateLimit().
            skipIf: (context) => Reflect.getMetadata(AUTH_RATE_LIMIT_KEY, context.getHandler()) !== true,
          },
        ],
      }),
    }),
    HealthModule,
    AuthModule,
    TenancyModule,
    TenantsModule,
    InvitationsModule,
    CustomersModule,
    EquipmentModule,
    WorkOrdersModule,
    MaintenanceModule,
    DashboardModule,
  ],
  providers: [
    // Orden de ejecución: origen → rate limit → sesión → empresa y rol.
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useExisting: SessionAuthGuard },
    { provide: APP_GUARD, useExisting: TenantGuard },
  ],
})
export class AppModule {}
