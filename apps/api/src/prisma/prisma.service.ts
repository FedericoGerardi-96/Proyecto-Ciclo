import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { AppConfig } from '../config/app-config.service.js';
import { PrismaClient } from '../generated/prisma/client.js';

interface RoleCheck {
  role: string;
  superuser: boolean;
  bypassRls: boolean;
  ownsRlsTables: boolean;
}

/**
 * Cliente Prisma 7 sobre el driver `pg` (driver adapter).
 *
 * Las tablas con RLS solo devuelven filas dentro de una transacción con
 * contexto: los servicios de negocio usan `ScopedDb`, no este cliente
 * directamente (ADR-004). Acceso directo solo para identidad (usuarios,
 * sesiones) e infraestructura (health).
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: AppConfig) {
    super({
      adapter: new PrismaPg({ connectionString: config.databaseUrl }),
    });
  }

  /**
   * Falla cerrado si la API se conecta con un rol que saltea RLS
   * (superusuario, BYPASSRLS o dueño de las tablas). Si la base no responde,
   * solo avisa: la disponibilidad la informa /health/ready.
   */
  async onModuleInit(): Promise<void> {
    let check: RoleCheck | undefined;
    try {
      [check] = await this.$queryRaw<RoleCheck[]>`
        SELECT r.rolname AS role,
               r.rolsuper AS superuser,
               r.rolbypassrls AS "bypassRls",
               EXISTS (
                 SELECT 1 FROM pg_class c
                 JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE n.nspname = 'public' AND c.relrowsecurity
                   AND pg_has_role(current_user, c.relowner, 'USAGE')
               ) AS "ownsRlsTables"
        FROM pg_roles r WHERE r.rolname = current_user`;
    } catch (error) {
      this.logger.warn(`No se pudo verificar el rol de la base al iniciar: ${(error as Error).message}`);
      return;
    }

    if (check && (check.superuser || check.bypassRls || check.ownsRlsTables)) {
      throw new Error(
        `La API se conecta como "${check.role}", que saltea Row-Level Security ` +
          '(superusuario, BYPASSRLS o dueño de las tablas). Usá el rol de la API (ver apps/api/.env.example).',
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
