# @ciclo/api

API REST de Ciclo: NestJS 12 (ESM), Prisma 7 sobre PostgreSQL, Vitest.

## Estructura

```text
src/
  main.ts            arranque (logger, puerto)
  app.setup.ts       pipeline HTTP compartido con los e2e (helmet, CORS, /api/v1, validación, errores, OpenAPI)
  app.module.ts      módulo raíz
  config/            variables de entorno validadas con Zod + AppConfig tipado
  common/            request ID, filtro de errores, ValidationPipe
  prisma/            PrismaService (driver adapter pg)
  modules/<dominio>/ módulos de negocio (hoy: health)
  generated/         cliente Prisma generado (no versionado)
prisma/
  schema.prisma      modelo de datos
  migrations/        migraciones SQL versionadas (no editar las ya aplicadas)
test/                e2e
```

## Scripts

| Script | Descripción |
| --- | --- |
| `start:dev` | API con recarga en caliente |
| `test` / `test:e2e` | Unitarios / e2e del pipeline HTTP |
| `lint` / `typecheck` / `build` | Calidad y build |
| `db:migrate` | Crea/aplica migraciones en desarrollo (`prisma migrate dev`) |
| `db:deploy` | Aplica migraciones pendientes (CI/producción) |
| `db:generate` | Regenera el cliente Prisma |
| `db:e2e` | Crea, migra y siembra con la demo la base `ciclo_e2e_test` de las pruebas de interfaz (lo corre `pnpm test:ui`) |

Variables de entorno: ver `.env.example`. La app no arranca si falta alguna obligatoria.
