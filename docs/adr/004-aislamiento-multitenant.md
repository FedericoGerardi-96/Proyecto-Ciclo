# ADR-004 — Aislamiento multi-tenant en tres capas

- **Estado:** aceptada · capas 1 y 3 implementadas (incrementos 3 y 4); capa 2 al crear las primeras tablas de negocio · **Fecha:** 29/11/2026 · **Revisión:** 30/11/2026

## Contexto
Todas las empresas comparten backend y base de datos. Una fuga entre tenants es el peor fallo posible del producto.

## Decisión
Base compartida con columna `tenant_id` y defensa en profundidad:

1. **Aplicación.** El tenant se resuelve en cada request a partir del header `X-Tenant` (slug elegido en la UI) y se **verifica contra una membresía activa** del usuario autenticado. Nunca se acepta `tenant_id` del cliente como prueba. Los repositorios reciben el tenant verificado como parámetro obligatorio; no existen búsquedas de negocio solo por `id`.
2. **Integridad en la base.** Cada tabla de negocio tiene `UNIQUE (tenant_id, id)` y las relaciones usan **FK compuestas** `(tenant_id, x_id) → (tenant_id, id)`: la base rechaza vincular una orden de A con un equipo de B aunque el ID exista.
3. **Row-Level Security.** Políticas `USING (tenant_id = app_current_tenant_id())` en tablas de negocio (la función lee `app.tenant_id`); la app se conecta con un rol sin superusuario ni `BYPASSRLS`; el valor se fija con `set_config('app.tenant_id', $1, true)` dentro de cada transacción. Las migraciones usan un rol distinto.

Un recurso de otro tenant responde **404**, igual que uno inexistente.

## Implementación de la capa 1 (incremento 3)

- `TenantGuard` global, después de `SessionAuthGuard`. Se activa en rutas con `@RequireTenant()` o `@Roles(...)`.
- Busca una membresía `ACTIVE` del usuario en la empresa del header, en cada request (perder la membresía corta el acceso de inmediato).
- Respuestas: sin header → `400 TENANT_REQUIRED`; empresa inexistente, ajena, slug inválido o membresía `INVITED`/`DISABLED` → `404 TENANT_NOT_FOUND` (idénticas); empresa suspendida → `403 TENANT_SUSPENDED` solo para sus miembros; rol no permitido → `403 FORBIDDEN_ROLE`.
- El rol se evalúa **por empresa**: la misma persona puede ser propietaria en una y técnica en otra.
- Los servicios reciben `TenantContext` (vía `@CurrentTenant()`) y filtran por `ctx.tenantId`. Si una ruta olvida `@RequireTenant()`, `@CurrentTenant()` falla cerrado (500) en lugar de operar sin empresa.
- Todas las respuestas llevan `Cache-Control: no-store`.

## Implementación de la capa 3 (incremento 4)

**Roles.** Tres roles con responsabilidades separadas:

| Rol | Quién lo usa | Características |
| --- | --- | --- |
| Dueño (`ciclo` en desarrollo) | Prisma Migrate (`DATABASE_MIGRATION_URL`) | Dueño de las tablas, por eso no está sujeto a RLS. La API nunca lo usa. |
| `ciclo_app` | Grupo de permisos, lo crea la migración | `NOLOGIN`, sin superusuario ni `BYPASSRLS`. Solo DML otorgado tabla por tabla; sin permisos sobre `_prisma_migrations`. |
| Rol de la API (`ciclo_api` en desarrollo) | La API (`DATABASE_URL`) | `LOGIN`, miembro de `ciclo_app`. En desarrollo y tests lo crea `scripts/db-roles.ts`; en producción se crea a mano en el proveedor. |

Al iniciar, la API verifica su rol y **no arranca** si es superusuario, tiene `BYPASSRLS` o es dueño de tablas con RLS.

**Contexto.** `ScopedDb` abre una transacción y fija `app.tenant_id` y/o `app.user_id` con `set_config(..., true)`, que es local a la transacción: la conexión vuelve al pool sin contexto. Sin contexto (o vacío) las políticas no devuelven filas (falla cerrado).

- `forTenant(ctx)`: rutas de negocio, con el `TenantContext` verificado por `TenantGuard`.
- `forUser(userId)`: resolución del header `X-Tenant` y `/me` (membresías propias y sus empresas).
- Registro: el id de la empresa nueva se genera en la base (`uuidv7()`, PostgreSQL 18) y se fija como contexto antes de insertarla. La disponibilidad del slug la decide la restricción `UNIQUE` (RLS oculta las empresas ajenas).

**Políticas.**

| Tabla | Lectura | Escritura |
| --- | --- | --- |
| `tenants` | empresa activa o con membresía del usuario | insertar/actualizar solo la empresa activa; sin `DELETE` |
| `tenant_settings` | empresa activa o con membresía del usuario (el selector muestra la marca de cada empresa) | empresa activa |
| `tenant_memberships` | de la empresa activa o propias del usuario | solo de la empresa activa |
| `users`, `sessions`, `password_resets` | sin RLS: el login busca por email y la sesión por hash antes de conocer usuario o empresa. Protegidas por la capa 1. | |

**Alcance de la protección.** RLS frena errores de la aplicación (una consulta que olvida filtrar o un `id` de otra empresa); no frena a un atacante que ejecute SQL arbitrario con el rol de la API, porque podría fijar el contexto. Por eso es una segunda barrera, no un reemplazo de la capa 1.

**Pruebas** (`test/int/rls.int-spec.ts`): con el mismo rol y pool de la API, sin contexto no se ven filas; con contexto solo las de esa empresa aunque la consulta no filtre; escrituras e inserciones hacia otra empresa se rechazan; el contexto no queda en la conexión; 40 transacciones en paralelo alternando empresas ven solo la suya. Se verificó que deshabilitar RLS o fijar el contexto a nivel sesión hace fallar las pruebas.

## Consecuencias
- Toda tabla nueva de negocio debe incluir `tenant_id`, la unicidad compuesta, sus FK compuestas, `ENABLE ROW LEVEL SECURITY` con su política (`tenant_id = app_current_tenant_id()`) y el `GRANT` explícito a `ciclo_app`, todo en su migración. Es parte de la Definition of Done.
- Los servicios de negocio acceden a la base solo mediante `ScopedDb.forTenant`.
- Producción necesita dos credenciales (migraciones y API) y crear el rol de la API a mano una vez.
- Tests negativos cross-tenant obligatorios por módulo.
