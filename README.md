# Ciclo

SaaS multi-tenant y de marca blanca para pequeñas empresas que instalan, reparan y mantienen equipos (inicialmente climatización).

> Estado: hitos [1](docs/plan/hito-1-fundaciones.md), [2](docs/plan/hito-2-clientes-sedes-equipos.md), [3](docs/plan/hito-3-ordenes-y-tecnicos.md) y [4](docs/plan/hito-4-mantenimiento-y-dashboard.md) cerrados. Para completar el MVP faltan el proveedor de email de la [recuperación de contraseña](docs/plan/recuperar-contrasena.md) y publicar la demo. Lo último: [logo de cada empresa y accesibilidad](docs/plan/logo-y-accesibilidad.md).
> La fuente de verdad del producto es [`CICLO_ESPECIFICACION_MAESTRA.md`](CICLO_ESPECIFICACION_MAESTRA.md).

## Estructura

```text
apps/api     API REST — NestJS 12, Prisma 7, PostgreSQL
apps/web     Frontend — Angular 22 (standalone, zoneless), Tailwind 4
docs/adr     Decisiones de arquitectura
docs/plan    Planes por hito
```

## Requisitos

- Node.js 24.22.3 o superior dentro de la 24.x (`.nvmrc`) y pnpm 11 (`corepack enable` o instalación global)
- Docker Desktop (para PostgreSQL local)

## Puesta en marcha

```bash
pnpm install                       # instala todo el monorepo y genera el cliente Prisma
cp apps/api/.env.example apps/api/.env
pnpm db:up                         # PostgreSQL 18 en Docker (127.0.0.1:5432)
pnpm db:migrate                    # aplica migraciones y crea el rol de la API (ADR-004)
pnpm db:seed                       # opcional: carga las empresas demo (se puede repetir)
pnpm dev:api                       # http://localhost:3000/api/v1  · OpenAPI en /api/docs
pnpm dev:web                       # http://localhost:4200
```

### Datos demo

`pnpm db:seed` crea dos empresas ficticias (SIMULACIÓN, solo desarrollo; definidas en `apps/api/prisma/demo-seed.ts`). Todas las cuentas usan la contraseña `ciclo-demo-2026`.

| Empresa (`X-Tenant`) | Color | Personas |
| --- | --- | --- |
| ClimaSur Servicios (`climasur`) | `#0E7490` | Ana Pereyra (propietaria) `ana@climasur.example` · Carlos Gómez (coordinador) `carlos@climasur.example` · Diego Ruiz (técnico) `diego@climasur.example` · Lucía Benítez (técnica) |
| Frío Norte Climatización (`frionorte`) | `#B45309` | Bruno Sosa (propietario) `bruno@frionorte.example` · Lucía Benítez (coordinadora) `lucia@tecnica.example` · Martín Díaz (invitación pendiente, sin cuenta) |

Lucía pertenece a las dos empresas con roles distintos: sirve para probar el selector de empresa. La invitación de Martín es un enlace de un solo uso (ADR-006): `pnpm db:seed` lo imprime al final; si se pierde, Bruno genera uno nuevo desde Miembros.

Cada empresa tiene además clientes, sedes y equipos de climatización de ejemplo (ClimaSur: 3 clientes y 6 equipos; Frío Norte: 2 clientes y 5 equipos), incluido un equipo viejo sin marca ni número de serie. Los números de serie demo empiezan con `DEMO-`. También tienen órdenes en todos los estados (ClimaSur: 9; Frío Norte: 2), fechadas a partir del día en que se corre el seed: Diego, técnico de ClimaSur, siempre tiene visitas para hoy. Y próximos mantenimientos sugeridos (ClimaSur: 5, uno por estado y vencimiento; Frío Norte: 2), relativos al mismo día.

### Web

`pnpm dev:web` reenvía `/api` a `http://localhost:3000` (`apps/web/proxy.conf.json`), así la cookie de sesión es del mismo origen: levantá también `pnpm dev:api`. Entrá con cualquier cuenta demo; con Lucía vas a ver el selector y cada empresa con su color.

Rutas: `/login`, `/registro` (alta de empresa), `/recuperar` y `/contrasena#<token>` (recuperar la contraseña; en desarrollo el enlace sale en la consola de la API), `/invitacion#<token>` (aceptar una invitación) y `/:slug` para trabajar dentro de una empresa (`/:slug/clientes`, `/:slug/equipos`, `/:slug/miembros`, `/:slug/configuracion`, `/:slug/cuenta`). Dentro de clientes: `nuevo`, `:id`, `:id/editar`, `:id/sedes/nueva`, `:id/sedes/:sedeId` y `:id/sedes/:sedeId/editar`; dentro de equipos: `nuevo` (con `?sede=` para llegar con la sede elegida), `:id` y `:id/editar`; dentro de órdenes (`/:slug/ordenes`): `agenda`, `nueva`, `:id` y `:id/editar`; las visitas propias, en `/:slug/visitas` (`:id` y `:id/trabajo`). El menú depende del rol: el técnico ve Mis visitas (su inicio) y Cuenta; el coordinador, Inicio, Órdenes, Clientes, Equipos, Mis visitas y Miembros; el propietario, además, Configuración de marca. En Miembros, el propietario invita personas (coordinador o técnico) con un enlace que comparte por WhatsApp o donde quiera, genera enlaces nuevos, anula invitaciones y quita o devuelve el acceso.

## Comandos de calidad

| Comando | Qué hace |
| --- | --- |
| `pnpm typecheck` | TypeScript estricto en todas las apps |
| `pnpm lint` | Lint (oxlint en API y web) |
| `pnpm test` | Tests unitarios de todas las apps |
| `pnpm test:e2e` | E2E del pipeline HTTP de la API (sin base de datos) |
| `pnpm test:int` | Integración de la API contra PostgreSQL real (requiere `pnpm db:up`; usa la base `ciclo_test`, que crea y migra sola) |
| `pnpm test:ui` | Pruebas de interfaz con Playwright: el flujo completo de una orden (oficina → técnico en el celular → historial del equipo), la invitación de un técnico, la recuperación de la contraseña, el logo, el zoom al 200 % y al 400 %, y una revisión automática de accesibilidad (WCAG 2.1 AA, axe). Requiere `pnpm db:up` y Chrome instalado; levanta su propia API (puerto 3100) y su propia web (puerto 4300) contra la base `ciclo_e2e_test`, que vuelve a sembrar con la demo en cada corrida, así no toca tu base de desarrollo |
| `pnpm build` | Build de producción de todas las apps |

GitHub Actions corre lo mismo en cada PR y en `main` (`.github/workflows/ci.yml`): un job con typecheck, lint, tests unitarios, e2e y build, otro con los tests de integración contra un PostgreSQL de servicio y otro con las pruebas de interfaz (Playwright, con el Chrome del runner; si fallan, el reporte queda como artefacto del job).

## API: convenciones

- Rutas bajo `/api/v1`. Health: `GET /api/v1/health/live` y `GET /api/v1/health/ready`.
- Autenticación por cookie de sesión (ADR-003): `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /me`. Recuperar la contraseña (ADR-007): `POST /auth/password/forgot` y `POST /auth/password/reset`. Toda ruta exige sesión salvo las marcadas como públicas.
- Empresa activa (ADR-004): las rutas de negocio exigen el header `X-Tenant: <slug>` y una membresía activa en esa empresa. Ej.: `GET /tenants/current`, `PATCH /tenants/current/settings`, `GET /tenants/current/members`, `PATCH /tenants/current/members/:id` (quitar o devolver el acceso).
- Logo de la empresa (ADR-008): `GET|PUT|DELETE /tenants/current/logo`. La imagen (PNG o JPEG, hasta 512 KB y 1024 px de lado) va tal cual en el cuerpo del `PUT`, solo propietario; `settings.logoVersion` cambia con cada imagen y es `null` si no hay.
- Invitaciones (ADR-006): `GET|POST /tenants/current/invitations`, `POST /tenants/current/invitations/:id/link` (enlace nuevo) y `DELETE /tenants/current/invitations/:id`; el enlace se acepta con las rutas públicas `POST /invitations/preview` y `POST /invitations/accept` (token en el body, con el límite de intentos del login).
- Clientes, sedes y equipos (propietario y coordinador): `/customers`, `/customers/:id/sites`, `/sites/:id` y `/equipment`. Los listados son paginados (`?page=&pageSize=`, máximo 100) y aceptan `?search=`, que no distingue mayúsculas ni acentos. El listado de clientes incluye `siteCount` y `localities` (localidades de sus sedes).
- Ediciones con `PATCH` parcial: un campo ausente no cambia, `null` borra un dato opcional.
- Errores con formato único: `{ "error": { "code", "message", "requestId", "details?" } }`.
- Cada respuesta incluye `X-Request-Id` para correlacionar con los logs.
