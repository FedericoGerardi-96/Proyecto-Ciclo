# ADR-004 — Aislamiento multi-tenant en tres capas

- **Estado:** aceptada (la capa 3 se implementa en un incremento posterior del Hito 1) · **Fecha:** 29/11/2026

## Contexto
Todas las empresas comparten backend y base de datos. Una fuga entre tenants es el peor fallo posible del producto.

## Decisión
Base compartida con columna `tenant_id` y defensa en profundidad:

1. **Aplicación.** El tenant se resuelve en cada request a partir del header `X-Tenant` (slug elegido en la UI) y se **verifica contra una membresía activa** del usuario autenticado. Nunca se acepta `tenant_id` del cliente como prueba. Los repositorios reciben el tenant verificado como parámetro obligatorio; no existen búsquedas de negocio solo por `id`.
2. **Integridad en la base.** Cada tabla de negocio tiene `UNIQUE (tenant_id, id)` y las relaciones usan **FK compuestas** `(tenant_id, x_id) → (tenant_id, id)`: la base rechaza vincular una orden de A con un equipo de B aunque el ID exista.
3. **Row-Level Security.** Políticas `USING (tenant_id = current_setting('app.current_tenant')::uuid)` en tablas de negocio; la app se conecta con un rol sin superusuario ni `BYPASSRLS`; el valor se fija con `set_config('app.current_tenant', $1, true)` dentro de cada transacción. Las migraciones usan un rol distinto.

Un recurso de otro tenant responde **404**, igual que uno inexistente.

## Consecuencias
- Toda tabla nueva de negocio debe incluir `tenant_id`, la unicidad compuesta, sus FK compuestas y, desde el incremento 4, su política RLS. Es parte de la Definition of Done.
- Tests negativos cross-tenant obligatorios por módulo.
