# ADR-004 — Aislamiento multi-tenant en tres capas

- **Estado:** aceptada · capa 1 implementada (incremento 3); capas 2 y 3 al crear las primeras tablas de negocio e incremento 4 · **Fecha:** 29/11/2026 · **Revisión:** 30/11/2026

## Contexto
Todas las empresas comparten backend y base de datos. Una fuga entre tenants es el peor fallo posible del producto.

## Decisión
Base compartida con columna `tenant_id` y defensa en profundidad:

1. **Aplicación.** El tenant se resuelve en cada request a partir del header `X-Tenant` (slug elegido en la UI) y se **verifica contra una membresía activa** del usuario autenticado. Nunca se acepta `tenant_id` del cliente como prueba. Los repositorios reciben el tenant verificado como parámetro obligatorio; no existen búsquedas de negocio solo por `id`.
2. **Integridad en la base.** Cada tabla de negocio tiene `UNIQUE (tenant_id, id)` y las relaciones usan **FK compuestas** `(tenant_id, x_id) → (tenant_id, id)`: la base rechaza vincular una orden de A con un equipo de B aunque el ID exista.
3. **Row-Level Security.** Políticas `USING (tenant_id = current_setting('app.current_tenant')::uuid)` en tablas de negocio; la app se conecta con un rol sin superusuario ni `BYPASSRLS`; el valor se fija con `set_config('app.current_tenant', $1, true)` dentro de cada transacción. Las migraciones usan un rol distinto.

Un recurso de otro tenant responde **404**, igual que uno inexistente.

## Implementación de la capa 1 (incremento 3)

- `TenantGuard` global, después de `SessionAuthGuard`. Se activa en rutas con `@RequireTenant()` o `@Roles(...)`.
- Busca una membresía `ACTIVE` del usuario en la empresa del header, en cada request (perder la membresía corta el acceso de inmediato).
- Respuestas: sin header → `400 TENANT_REQUIRED`; empresa inexistente, ajena, slug inválido o membresía `INVITED`/`DISABLED` → `404 TENANT_NOT_FOUND` (idénticas); empresa suspendida → `403 TENANT_SUSPENDED` solo para sus miembros; rol no permitido → `403 FORBIDDEN_ROLE`.
- El rol se evalúa **por empresa**: la misma persona puede ser propietaria en una y técnica en otra.
- Los servicios reciben `TenantContext` (vía `@CurrentTenant()`) y filtran por `ctx.tenantId`. Si una ruta olvida `@RequireTenant()`, `@CurrentTenant()` falla cerrado (500) en lugar de operar sin empresa.
- Todas las respuestas llevan `Cache-Control: no-store`.

## Consecuencias
- Toda tabla nueva de negocio debe incluir `tenant_id`, la unicidad compuesta, sus FK compuestas y, desde el incremento 4, su política RLS. Es parte de la Definition of Done.
- Tests negativos cross-tenant obligatorios por módulo.
