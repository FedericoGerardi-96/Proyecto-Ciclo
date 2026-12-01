/**
 * Base exclusiva para tests de integración. Los tests vacían tablas, así que
 * nunca debe apuntar a la base de desarrollo: se exige el sufijo `_test`.
 *
 * Mismos dos roles que en runtime (ADR-004):
 * - TEST_DATABASE_URL: rol de la API (sujeto a RLS). Lo usa la app bajo prueba.
 * - TEST_MIGRATION_DATABASE_URL: dueño de las tablas. Crea la base, migra y
 *   prepara/verifica datos en los tests (saltea RLS a propósito).
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://ciclo_api:ciclo_api_dev@localhost:5432/ciclo_test';

export const TEST_MIGRATION_DATABASE_URL =
  process.env.TEST_MIGRATION_DATABASE_URL ?? 'postgresql://ciclo:ciclo_dev@localhost:5432/ciclo_test';

export function assertIsTestDatabase(url: string): URL {
  const parsed = new URL(url);
  const name = parsed.pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) {
    throw new Error(`Por seguridad, los tests de integración solo corren sobre una base *_test (recibido: "${name}")`);
  }
  return parsed;
}
