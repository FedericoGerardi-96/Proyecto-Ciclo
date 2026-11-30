# Hito 1 — Fundaciones técnicas: plan

> Estado: **en curso** · Última revisión: 29/11/2026
> Entregable del hito (según la especificación §16): dos empresas de prueba independientes, con branding distinto y sesión funcional, sobre una base probada.

## 1. Versiones verificadas (29/11/2026)

| Pieza | Versión | Nota |
| --- | --- | --- |
| Node.js | 24.x LTS (24.15 local) | Angular 22 exige `^22.22.3 \|\| ^24.15.0`; Nest 12 exige `>=20`. Fijado en `.nvmrc` y `engines`. |
| pnpm | 11.x | Workspaces nativos, un solo lockfile. |
| Angular / CLI | 22.3 | Standalone, zoneless, Vitest, Tailwind generado por el CLI. |
| NestJS / CLI | 12.6 / 12.0 | Proyecto ESM + Vitest (default de Nest 12). |
| Prisma | 7.10.1 (`prisma` y `@prisma/client`) | El tag `latest` del CLI apunta a `8.0.0-rc.36`: **no** usar RCs. |
| PostgreSQL | 18 (imagen `postgres:18-alpine`) | Verificar versión disponible en Neon antes del deploy. |

Las versiones exactas quedan en `pnpm-lock.yaml`; este cuadro solo documenta la verificación.

## 2. Estructura del monorepo

```text
apps/api      NestJS (monolito modular)
apps/web      Angular (SPA)
docs/adr      decisiones de arquitectura
docs/plan     planes por hito
docker-compose.yml   PostgreSQL local
```

Sin `packages/contracts` todavía: el contrato es el OpenAPI de la API. Se crea un paquete compartido solo si aparece duplicación real (ver ADR-001).

## 3. Incrementos del hito

1. ✅ **Armazón**: monorepo, app Nest con configuración validada, prefijo `/api/v1`, errores consistentes con request ID, helmet, CORS por entorno, OpenAPI, health check, Prisma con esquema de identidad/tenancy y migración inicial, Docker Compose. App Angular generada sin lógica.
2. ✅ **Autenticación** (30/11/2026): registro de empresa (tenant + settings + membresía propietario en una transacción), login/logout, sesión por cookie, rate limiting, protección por `Origin`, guard global deny-by-default, `GET /me`. Suite de integración contra PostgreSQL (`pnpm test:int`, base `ciclo_test`). Pendientes de auth listados en ADR-003 (recuperación de contraseña, verificación de email).
3. ✅ **Contexto de tenant y autorización** (30/11/2026): `TenantGuard` con `X-Tenant` + membresía activa, `@RequireTenant()`, `@Roles()` por empresa, `@CurrentTenant()`. Endpoints `GET /tenants/current`, `PATCH /tenants/current/settings` (propietario; HU-01 con color de texto accesible calculado) y `GET /tenants/current/members` (propietario y coordinador). 21 tests de integración de aislamiento y roles (HU-05). Pendiente: invitaciones de miembros y logo (requiere almacenamiento de archivos).
4. **RLS como segunda barrera** (ADR-004), con tests usando el mismo rol y pool del runtime.
5. **Frontend base**: shell, login, selección de empresa, tokens white label con validación de contraste.
6. **CI**: GitHub Actions con lint, typecheck, tests (con Postgres de servicio) y build.

## 4. Decisiones (ver `docs/adr`)

- ADR-001 Monorepo con pnpm workspaces, sin Nx.
- ADR-002 Prisma 7 como ORM (aceptada con condiciones).
- ADR-003 Autenticación propia con sesiones opacas en cookie.
- ADR-004 Aislamiento multi-tenant: alcance explícito en aplicación + FK compuestas + RLS.
- ADR-005 Identificadores UUIDv7.

## 5. Riesgos concretos

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Docker no instalado en la máquina de desarrollo | No se puede levantar Postgres ni correr tests de integración | Instalar Docker Desktop (o PostgreSQL nativo); la migración inicial se genera sin DB con `prisma migrate diff`. |
| Cookies entre dominios en la demo (Cloudflare Pages ↔ Render) | Navegadores bloquean cookies de terceros; la sesión no funcionaría | Servir la API bajo el mismo sitio: dominio propio con subdominios (`app.` / `api.`) o proxy `/api` desde Pages. Decidir antes del deploy (ADR-003). |
| RLS + pool de conexiones mal configurado | Fuga de datos entre tenants | `set_config(..., true)` dentro de cada transacción, rol sin `BYPASSRLS`, tests alternando tenants en el mismo pool. |
| Render Free se duerme | Demo lenta en el primer request | Documentarlo; no depender de cron en ese servicio. |
| `pnpm test:int` aborta a veces en Windows (worker de Vitest, código 0xC0000409, ~10-20 %) | Falsos rojos locales | No es código de la app: la misma suite en Linux (Node 24.22) dio 0/20. Volver a correr; actualizar Node local a la última 24.x; la referencia es CI en Linux (incremento 6). |
| Alcance grande para una sola persona | Hitos inconclusos | Cerrar cada incremento probado antes de abrir el siguiente. |

## 6. Decisiones pendientes

- Dominio y hosting definitivos de la demo (condiciona cookies).
- Proveedor de email para recuperación de contraseña (en desarrollo: salida a consola, rotulada como simulación).
- Hito 0: entrevistas con empresas reales (recomendado antes del Hito 3).
