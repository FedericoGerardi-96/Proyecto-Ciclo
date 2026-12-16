# Instrucciones para agentes de IA

1. Antes de cualquier tarea, leé `CICLO_ESPECIFICACION_MAESTRA.md` (en especial §0 «Instrucciones obligatorias», §3.4 «Aislamiento» y §15.4 «Definition of Done»).
2. Revisá las decisiones vigentes en `docs/adr/` y el plan del hito actual en `docs/plan/`.
3. Cada app tiene su propio `AGENTS.md` con convenciones específicas (`apps/api/AGENTS.md`).
4. Monorepo pnpm: instalá dependencias con `pnpm --filter <@ciclo/api|@ciclo/web> add ...`, nunca con npm.
5. No afirmes que algo pasa sin haber corrido `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:e2e`, `pnpm test:int` (requiere `pnpm db:up`), `pnpm test:ui` (Playwright, también requiere `pnpm db:up`) y `pnpm build`.
6. Comunicación con el usuario y documentación en español rioplatense; código e identificadores en inglés.
7. Prisma 7: `prisma migrate dev` no regenera el cliente; usá `pnpm db:migrate` (lo hace) o `pnpm --filter @ciclo/api db:generate`.
