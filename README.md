# Ciclo

SaaS multi-tenant y de marca blanca para pequeñas empresas que instalan, reparan y mantienen equipos (inicialmente climatización).

> Estado: **Hito 1 — Fundaciones técnicas** (en curso). Ver [`docs/plan/hito-1-fundaciones.md`](docs/plan/hito-1-fundaciones.md).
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
pnpm dev:api                       # http://localhost:3000/api/v1  · OpenAPI en /api/docs
pnpm dev:web                       # http://localhost:4200
```

## Comandos de calidad

| Comando | Qué hace |
| --- | --- |
| `pnpm typecheck` | TypeScript estricto en todas las apps |
| `pnpm lint` | Lint (oxlint en la API) |
| `pnpm test` | Tests unitarios de todas las apps |
| `pnpm test:e2e` | E2E del pipeline HTTP de la API (sin base de datos) |
| `pnpm test:int` | Integración de la API contra PostgreSQL real (requiere `pnpm db:up`; usa la base `ciclo_test`, que crea y migra sola) |
| `pnpm build` | Build de producción de todas las apps |

## API: convenciones

- Rutas bajo `/api/v1`. Health: `GET /api/v1/health/live` y `GET /api/v1/health/ready`.
- Autenticación por cookie de sesión (ADR-003): `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /me`. Toda ruta exige sesión salvo las marcadas como públicas.
- Empresa activa (ADR-004): las rutas de negocio exigen el header `X-Tenant: <slug>` y una membresía activa en esa empresa. Ej.: `GET /tenants/current`, `PATCH /tenants/current/settings`, `GET /tenants/current/members`.
- Errores con formato único: `{ "error": { "code", "message", "requestId", "details?" } }`.
- Cada respuesta incluye `X-Request-Id` para correlacionar con los logs.
