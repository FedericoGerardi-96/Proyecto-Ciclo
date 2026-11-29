# ADR-001 — Monorepo con pnpm workspaces

- **Estado:** aceptada · **Fecha:** 29/11/2026

## Contexto
Frontend (Angular) y backend (NestJS) evolucionan juntos y los desarrolla una sola persona. La especificación pide un monorepo sencillo, sin Nx ni herramientas ceremoniales.

## Alternativas
1. Dos repositorios: más fricción para cambios que tocan API y UI a la vez.
2. Nx / Turborepo: caché y grafos de tareas útiles a escala, innecesarios con dos apps.
3. **pnpm workspaces**: un lockfile, scripts por app, instalación estricta (sin dependencias fantasma).

## Decisión
pnpm workspaces con `apps/api` y `apps/web`. Cada app conserva su propio `package.json`, configuración de TypeScript, lint y tests; la raíz solo orquesta (`pnpm -r`, `--filter`).

No se crea `packages/contracts` hasta que haya tipos duplicados que justifiquen el acoplamiento. El contrato oficial es OpenAPI.

## Consecuencias
- Simple de entender y de mover a CI.
- Si más adelante el build se vuelve lento, se puede sumar Turborepo sin reestructurar carpetas.
