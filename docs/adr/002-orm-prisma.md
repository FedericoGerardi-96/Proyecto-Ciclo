# ADR-002 — Prisma 7 como ORM

- **Estado:** aceptada · **Fecha:** 29/11/2026 · **Revisión:** 30/11/2026 (condición de RLS verificada)

## Contexto
La especificación propone Prisma, condicionado a verificar versión, transacciones y compatibilidad con la estrategia multi-tenant (RLS).

## Alternativas
1. **Prisma 7**: esquema declarativo legible, migraciones SQL versionadas, cliente tipado. Desde la v7 usa *driver adapters* (`@prisma/adapter-pg`, driver `pg`) y un cliente generado en el proyecto, ESM.
2. Drizzle: SQL más explícito y liviano; migraciones menos maduras para revisar a mano.
3. Kysely / SQL plano: control total, más código propio para migraciones y tipos.

## Decisión
Prisma 7.10.1 (estable). Reglas:
- Migraciones SQL versionadas en `apps/api/prisma/migrations`, revisadas antes de aplicar; nunca editar una ya aplicada.
- Invariantes que Prisma no expresa (FK compuestas con `tenant_id`, `CHECK`, políticas RLS) se escriben en SQL dentro de la migración.
- Cada operación con contexto de tenant corre en una transacción interactiva que fija `app.tenant_id` (y `app.user_id`) con `set_config(..., true)` (equivalente a `SET LOCAL`), mediante `ScopedDb`.

## Condiciones de revisión
Reemplazar si las pruebas del incremento RLS muestran que el contexto de tenant puede filtrarse entre conexiones del pool, o si el costo de las transacciones por request resulta inaceptable.

**Resultado (incremento 4, 30/11/2026):** sin filtración. Con el mismo rol y pool de la API, 40 transacciones en paralelo alternando empresas y consultas sin contexto intercaladas ven solo lo suyo; fijar el contexto a nivel sesión (mutación) hace fallar esas pruebas. El costo por request (una transacción más un `set_config`) no se midió bajo carga: revisarlo cuando haya tablas de negocio con volumen.

## Consecuencias
- Toda consulta de negocio pasa por un servicio de acceso con tenant explícito; no se inyecta el cliente Prisma crudo en los módulos de dominio.
