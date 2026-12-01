import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import pg from 'pg';
import { ensureRuntimeRole } from '../../scripts/db-roles.js';
import { assertIsTestDatabase, TEST_DATABASE_URL, TEST_MIGRATION_DATABASE_URL } from './test-database.js';

/**
 * Prepara la base de tests una vez por corrida: la crea si no existe, aplica
 * las migraciones versionadas (las mismas que en producción, no `db push`) y
 * deja listo el rol de la API, igual que en runtime.
 */
export default async function setup(): Promise<void> {
  assertIsTestDatabase(TEST_DATABASE_URL);
  const url = assertIsTestDatabase(TEST_MIGRATION_DATABASE_URL);
  const dbName = url.pathname.slice(1);

  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString() });
  try {
    await client.connect();
  } catch (error) {
    throw new Error(
      'No se pudo conectar a PostgreSQL para los tests de integración. ¿Está levantado? (pnpm db:up)',
      { cause: error },
    );
  }
  try {
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (exists.rowCount === 0) {
      // Identificador validado por assertIsTestDatabase + comillas dobles.
      await client.query(`CREATE DATABASE "${dbName.replace(/"/g, '')}"`);
    }
  } finally {
    await client.end();
  }

  execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_MIGRATION_URL: TEST_MIGRATION_DATABASE_URL },
    stdio: 'pipe',
  });

  await ensureRuntimeRole(TEST_MIGRATION_DATABASE_URL, TEST_DATABASE_URL);
}
