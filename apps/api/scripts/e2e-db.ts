import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { seedDemo } from '../prisma/demo-seed.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PasswordService } from '../src/modules/auth/password.service.js';
import { ensureRuntimeRole } from './db-roles.js';

/**
 * Prepara la base de las pruebas de interfaz (Playwright, `pnpm test:ui`):
 * la crea si no existe, aplica las migraciones, deja listo el rol de la API y
 * carga los datos demo desde cero. Es una base propia (`ciclo_e2e_test`), así
 * no toca la de desarrollo ni choca con los tests de integración.
 *
 * Uso: `pnpm --filter @ciclo/api db:e2e` (lo corre Playwright antes de
 * levantar la API).
 */
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  'postgresql://ciclo_api:ciclo_api_dev@localhost:5432/ciclo_e2e_test';
export const E2E_MIGRATION_DATABASE_URL =
  process.env.E2E_MIGRATION_DATABASE_URL ??
  'postgresql://ciclo:ciclo_dev@localhost:5432/ciclo_e2e_test';

function databaseName(url: string): string {
  const name = new URL(url).pathname.slice(1);
  // Se borra y se vuelve a sembrar en cada corrida: nunca la base de desarrollo.
  if (!name.endsWith('_test')) {
    throw new Error(
      `Por seguridad, las pruebas de interfaz solo corren sobre una base *_test (recibido: "${name}")`,
    );
  }
  return name;
}

async function createDatabase(url: string): Promise<void> {
  const name = databaseName(url);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString() });
  try {
    await client.connect();
  } catch (error) {
    throw new Error(
      'No se pudo conectar a PostgreSQL. ¿Está levantado? (pnpm db:up)',
      { cause: error },
    );
  }
  try {
    const exists = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [name],
    );
    if (exists.rowCount === 0) {
      await client.query(`CREATE DATABASE ${client.escapeIdentifier(name)}`);
    }
  } finally {
    await client.end();
  }
}

export async function prepareE2eDatabase(): Promise<void> {
  databaseName(E2E_DATABASE_URL);
  await createDatabase(E2E_MIGRATION_DATABASE_URL);

  execFileSync(
    process.execPath,
    [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'],
    {
      env: {
        ...process.env,
        DATABASE_MIGRATION_URL: E2E_MIGRATION_DATABASE_URL,
      },
      stdio: 'pipe',
    },
  );
  await ensureRuntimeRole(E2E_MIGRATION_DATABASE_URL, E2E_DATABASE_URL);

  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: E2E_MIGRATION_DATABASE_URL }),
  });
  try {
    const passwords = new PasswordService();
    await seedDemo(db, (password) => passwords.hash(password));
  } finally {
    await db.$disconnect();
  }
}

if (import.meta.main) {
  if (process.env.NODE_ENV === 'production') {
    console.error(
      'La base de las pruebas de interfaz no se prepara en producción.',
    );
    process.exit(1);
  }
  await prepareE2eDatabase();
  console.log(
    `Base ${databaseName(E2E_DATABASE_URL)} lista con los datos demo.`,
  );
}
