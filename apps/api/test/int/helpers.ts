import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Response } from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { AppConfig } from '../../src/config/app-config.service.js';
import { PasswordService } from '../../src/modules/auth/password.service.js';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { TEST_MIGRATION_DATABASE_URL } from './test-database.js';

export const SESSION_COOKIE = 'ciclo_session';

export interface TestApp {
  app: NestExpressApplication;
  /** Cliente de la app: rol de la API, sujeto a RLS (el mismo pool del runtime). */
  prisma: PrismaService;
  /**
   * Cliente con el rol dueño de las tablas: saltea RLS. Solo para preparar y
   * verificar datos desde los tests, nunca para simular a la API.
   */
  admin: PrismaClient;
}

export interface TestAppOptions {
  /** Reemplaza AppConfig (p. ej. una subclase con límites distintos). */
  config?: typeof AppConfig;
}

/** App completa (mismo pipeline que producción) contra la base de tests. */
export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (options.config) {
    builder.overrideProvider(AppConfig).useClass(options.config);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
  const admin = createAdminClient();
  // Al cerrar la app se cierra también el cliente admin.
  const close = app.close.bind(app);
  app.close = async () => {
    await close();
    await admin.$disconnect();
  };
  return { app, prisma: app.get(PrismaService), admin };
}

export function createAdminClient(): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_MIGRATION_DATABASE_URL }) });
}

/** Vacía todas las tablas (CASCADE alcanza a las dependientes). Con el rol dueño. */
export async function resetDatabase(admin: PrismaClient): Promise<void> {
  await admin.$executeRawUnsafe('TRUNCATE TABLE "users", "tenants" CASCADE');
}

/** Extrae el valor de la cookie de sesión de una respuesta, o undefined. */
export function sessionTokenFrom(res: Response): string | undefined {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = header?.find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  const value = cookie?.split(';')[0]?.slice(SESSION_COOKIE.length + 1);
  return value ? decodeURIComponent(value) : undefined;
}

export function setCookieHeader(res: Response): string {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  return header?.find((c) => c.startsWith(`${SESSION_COOKIE}=`)) ?? '';
}

export function cookie(token: string): string {
  return `${SESSION_COOKIE}=${token}`;
}

/** Contador para generar datos únicos dentro de una corrida. */
let counter = 0;

export interface MemberSpec {
  tenantSlug: string;
  role: 'OWNER' | 'COORDINATOR' | 'TECHNICIAN';
  status?: 'ACTIVE' | 'DISABLED';
  /** Si se indica, reutiliza ese usuario (persona con membresías en varias empresas). */
  email?: string;
}

export const MEMBER_PASSWORD = 'clave-de-miembro-123';

/**
 * Suma un miembro a una empresa directamente en la base (atajo de los tests;
 * el camino real es la invitación). Crea el usuario si el email no está registrado.
 */
export async function addMember(ctx: TestApp, spec: MemberSpec): Promise<{ email: string }> {
  counter += 1;
  const email = spec.email ?? `miembro${counter}@ejemplo.com`;
  const passwordHash = await ctx.app.get(PasswordService).hash(MEMBER_PASSWORD);
  const user = await ctx.admin.user.upsert({
    where: { email },
    create: { email, displayName: `Miembro ${counter}`, passwordHash },
    update: {},
  });
  const tenant = await ctx.admin.tenant.findUniqueOrThrow({ where: { slug: spec.tenantSlug } });
  await ctx.admin.tenantMembership.create({
    data: { tenantId: tenant.id, userId: user.id, role: spec.role, status: spec.status ?? 'ACTIVE' },
  });
  return { email };
}

/** Datos de registro válidos y únicos por llamada. */
export function registration(overrides: Partial<Record<string, unknown>> = {}) {
  counter += 1;
  return {
    companyName: `Empresa ${counter}`,
    slug: `empresa-${counter}`,
    ownerName: `Persona ${counter}`,
    email: `persona${counter}@ejemplo.com`,
    password: 'clave-segura-123',
    ...overrides,
  };
}
