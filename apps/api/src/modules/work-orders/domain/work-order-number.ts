import type { Tx } from '../../../prisma/scoped-db.js';

const COUNTER = 'work_order_number';

/**
 * Próximo número de orden de la empresa (#1, #2…). Un único upsert atómico:
 * dos altas simultáneas esperan la una a la otra en la fila del contador y no
 * repiten número. Corre dentro de la transacción del alta, así un alta que
 * falla no consume número. `UNIQUE (tenant_id, number)` respalda la regla.
 */
export async function nextWorkOrderNumber(
  tx: Tx,
  tenantId: string,
): Promise<number> {
  const [row] = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "tenant_counters" ("tenant_id", "name", "value")
    VALUES (${tenantId}::uuid, ${COUNTER}, 1)
    ON CONFLICT ("tenant_id", "name") DO UPDATE SET "value" = "tenant_counters"."value" + 1
    RETURNING "value"`;
  if (!row) throw new Error('No se pudo obtener el número de orden');
  return row.value;
}

/** «#0042» (al menos cuatro dígitos, para que se lea y se dicte fácil). */
export function formatWorkOrderNumber(n: number): string {
  return `#${String(n).padStart(4, '0')}`;
}
