import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    // Entorno fijo para los tests: no depende del .env del desarrollador.
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://test:test@localhost:5432/ciclo_test',
      CORS_ORIGINS: 'http://localhost:4200',
      LOG_FORMAT: 'pretty',
    },
  },
});
