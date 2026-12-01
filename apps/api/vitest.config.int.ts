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
    // Antecedente (30/11/2026): en Windows con Node 24.15 el worker abortaba a
    // veces con 0xC0000409 ("Worker exited unexpectedly", ~10-20% de las
    // corridas); no era argon2, ni memoria, ni la apertura de servidores HTTP.
    // Se resolvió actualizando a Node 24.22.3 (0/40 en Windows, 0/20 en Linux),
    // por eso `engines` exige ^24.22.3. Si reaparece, revisar la versión de Node.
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
