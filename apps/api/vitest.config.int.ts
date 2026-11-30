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
    // Un solo proceso para todos los archivos. Con aislamiento por archivo, en
    // Windows el proceso del archivo anterior a veces moría de forma abrupta al
    // arrancar el siguiente ("Worker exited unexpectedly", ~20% de las corridas;
    // 0/25 sin aislamiento). Cada archivo crea y cierra su propia app y
    // resetDatabase() limpia la base, así que no comparten estado.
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
