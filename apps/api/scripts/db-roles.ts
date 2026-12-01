import { existsSync } from 'node:fs';
import pg from 'pg';

/**
 * Crea (o actualiza) el rol LOGIN con el que se conecta la API y lo hace
 * miembro de `ciclo_app`, el rol de permisos creado por las migraciones
 * (ADR-004, capa 3). Solo para desarrollo y tests: en producción el rol se
 * crea a mano en el proveedor (ver docs/adr/004-aislamiento-multitenant.md).
 *
 * Uso: `pnpm --filter @ciclo/api db:roles` (lo corre `db:migrate`).
 * Lee DATABASE_MIGRATION_URL (rol dueño, con CREATEROLE) y DATABASE_URL
 * (usuario y contraseña del rol de la API).
 */
export async function ensureRuntimeRole(migrationUrl: string, runtimeUrl: string): Promise<void> {
  const runtime = new URL(runtimeUrl);
  const admin = new URL(migrationUrl);
  const roleName = decodeURIComponent(runtime.username);
  const password = decodeURIComponent(runtime.password);

  if (!roleName || !password) {
    throw new Error('DATABASE_URL debe incluir usuario y contraseña del rol de la API');
  }
  if (roleName === decodeURIComponent(admin.username)) {
    throw new Error(
      'DATABASE_URL y DATABASE_MIGRATION_URL usan el mismo rol: la API saltearía RLS. Usá un rol propio para la API.',
    );
  }

  const client = new pg.Client({ connectionString: migrationUrl });
  await client.connect();
  try {
    const role = client.escapeIdentifier(roleName);
    const secret = client.escapeLiteral(password);
    const exists = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [roleName]);
    const verb = exists.rowCount === 0 ? 'CREATE' : 'ALTER';
    // CREATE/ALTER ROLE no aceptan parámetros: identificador y literal escapados por pg.
    await client.query(
      `${verb} ROLE ${role} LOGIN PASSWORD ${secret} NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE INHERIT`,
    );
    await client.query(`GRANT ciclo_app TO ${role}`);
  } finally {
    await client.end();
  }
}

if (import.meta.main) {
  if (existsSync('.env')) {
    process.loadEnvFile('.env');
  }
  const { DATABASE_MIGRATION_URL, DATABASE_URL, NODE_ENV } = process.env;
  if (NODE_ENV === 'production') {
    console.error('db:roles es solo para desarrollo y tests; en producción el rol se crea a mano.');
    process.exit(1);
  }
  if (!DATABASE_MIGRATION_URL || !DATABASE_URL) {
    console.error('Faltan DATABASE_MIGRATION_URL y/o DATABASE_URL (ver apps/api/.env.example).');
    process.exit(1);
  }
  try {
    await ensureRuntimeRole(DATABASE_MIGRATION_URL, DATABASE_URL);
    console.log(`Rol de la API listo: ${decodeURIComponent(new URL(DATABASE_URL).username)} (miembro de ciclo_app)`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
