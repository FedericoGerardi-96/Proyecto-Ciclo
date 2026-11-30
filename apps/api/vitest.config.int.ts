import { defineConfig } from 'vitest/config';
import { TEST_DATABASE_URL } from './test/int/test-database.js';

/** Integración contra PostgreSQL real (requiere `pnpm db:up`). */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/int/**/*.int-spec.ts'],
    globalSetup: ['./test/int/global-setup.ts'],
    // Todos los archivos comparten la misma base: se ejecutan de a uno.
    fileParallelism: false,
    // Un solo proceso para todos los archivos: cada archivo crea y cierra su
    // propia app y resetDatabase() limpia la base, así que no comparten estado.
    //
    // Problema conocido (30/11/2026): en Windows con Node 24.15 el worker a
    // veces aborta con 0xC0000409 ("Worker exited unexpectedly", ~10-20% de las
    // corridas). Diagnóstico: no es argon2 (falla igual sin cargar el addon), ni
    // memoria (~300 MB), ni la apertura de servidores HTTP. La misma suite en
    // Linux con Node 24.22 dio 0/20 fallos. Si aparece, volver a correr; la
    // referencia es el resultado en Linux (CI). Ver docs/plan/hito-1-fundaciones.md.
    isolate: false,
    maxWorkers: 1,
    hookTimeout: 60_000,
    testTimeout: 30_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DATABASE_URL,
      CORS_ORIGINS: 'http://localhost:4200',
      LOG_FORMAT: 'pretty',
      // Alto para no interferir; el rate limit tiene su propio archivo de tests.
      AUTH_RATE_LIMIT_PER_MINUTE: '1000',
    },
  },
});
