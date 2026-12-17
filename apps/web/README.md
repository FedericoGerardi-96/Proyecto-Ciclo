# @ciclo/web

Frontend de Ciclo: Angular 22 (standalone, zoneless, `OnPush`), Tailwind CSS 4, Vitest.

Pantallas por funcionalidad en `src/app/features/` (acceso, clientes, sedes, equipos, órdenes, visitas del técnico, miembros y marca). Pruebas de interfaz de punta a punta en `e2e/` (Playwright).

| Script | Descripción |
| --- | --- |
| `start` | Dev server en http://localhost:4200 |
| `test` | Tests unitarios (Vitest) |
| `build` | Build de producción en `dist/web` |
| `typecheck` | TypeScript estricto (app y pruebas de interfaz) |
| `lint` | oxlint sobre `src/` y `e2e/` |
| `test:ui` | Pruebas de interfaz con Playwright (`playwright.config.ts`): levanta su propia API y web; requiere `pnpm db:up` y Chrome. `pnpm exec playwright test --ui` las abre en modo interactivo |
