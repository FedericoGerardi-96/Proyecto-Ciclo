import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Response } from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { AppConfig } from '../../src/config/app-config.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

export const SESSION_COOKIE = 'ciclo_session';

export interface TestApp {
  app: NestExpressApplication;
  prisma: PrismaService;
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
  return { app, prisma: app.get(PrismaService) };
}

/** Vacía todas las tablas de negocio (CASCADE alcanza a las dependientes). */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "users", "tenants" CASCADE');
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

let counter = 0;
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
