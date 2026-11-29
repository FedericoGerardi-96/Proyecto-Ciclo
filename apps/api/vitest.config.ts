import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resuelve los alias de paths declarados en tsconfig.json. Requiere Vite 8.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
    exclude: ['src/generated/**', 'node_modules/**'],
  },
});
