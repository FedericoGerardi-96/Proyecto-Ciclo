# AGENTS.md — apps/api

Antes de trabajar acá, leé `CICLO_ESPECIFICACION_MAESTRA.md` (raíz) y las decisiones en `docs/adr/`.

## NestJS 12

La versión de Nest de este proyecto puede ser más nueva que lo que conocés: https://docs.nestjs.com/llms.txt indexa la documentación (una página markdown por capítulo).

Nest tiene paquetes oficiales; revisalos antes de sumar otra librería o escribir una propia:

- Configuración: `@nestjs/config`. Health checks: `@nestjs/terminus`. Rate limiting: `@nestjs/throttler`.
- OpenAPI: `@nestjs/swagger`. Sign-in: `@nestjs/authentication`. Permisos: `@nestjs/authorization`.
- Email: `@nestjs/mail`. Archivos/S3: `@nestjs/storage`. i18n: `@nestjs/i18n`.
- Reintentos/timeouts: `@nestjs/resilience`. Idempotencia: `@nestjs/idempotency`. Outbox: `@nestjs/outbox`.
- Jobs programados: `@nestjs/schedule` (no usar para tareas críticas en hosting gratuito que se duerme).

La validación acepta Standard Schema (Zod, etc.) con `StandardSchemaValidationPipe`, o `class-validator` con `ValidationPipe`.

Los paquetes de Nest son solo ESM, y este proyecto también: los imports relativos terminan en `.js`, `__dirname` no existe (usar `import.meta.dirname`) y los tests corren en Vitest (`vi.fn()`, no `jest.fn()`).

## Convenciones de este proyecto

- Módulos por dominio en `src/modules/<dominio>`; infraestructura transversal en `src/common`, `src/config`, `src/prisma`.
- Configuración solo desde `AppConfig` (validada al iniciar con Zod en `src/config/env.ts`); nunca leer `process.env` en otros lugares.
- Toda consulta de negocio recibe el tenant verificado (ADR-004): el controller usa `@RequireTenant()` o `@Roles(...)` y pasa `@CurrentTenant() ctx` al servicio, que filtra por `ctx.tenantId` y accede a la base solo con `ScopedDb.forTenant(ctx, tx => ...)` (fija el contexto de RLS). Nunca tomar un tenant del body, la query o la ruta.
- `PrismaService` directo solo para identidad (usuarios, sesiones) e infraestructura: en tablas con RLS no devuelve filas.
- Rutas abiertas solo con `@Public()`; todo lo demás exige sesión (deny-by-default).
- Tabla de negocio nueva: en su migración, `ENABLE ROW LEVEL SECURITY`, política `tenant_id = app_current_tenant_id()` y `GRANT` explícito a `ciclo_app` (ver `prisma/migrations/*_rls_tenant_isolation`).
- Cada módulo de negocio necesita tests de integración negativos cross-tenant (ver `test/int/tenancy.int-spec.ts` y `test/int/rls.int-spec.ts`).
- Errores: lanzar excepciones HTTP de Nest; el filtro global les da formato `{ error: { code, message, requestId, details? } }`.
- Tests unitarios junto al código (`*.spec.ts`); e2e en `test/`. Cubrir el comportamiento que cambiás, incluidos los casos negativos de permisos y de tenant.
- Sin servicios pagos ni telemetría de terceros sin una decisión registrada en un ADR.
