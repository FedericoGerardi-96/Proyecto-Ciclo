import { defineConfig, devices } from '@playwright/test';
import { OUTBOX_FILE } from './e2e/outbox';

/**
 * Pruebas de interfaz de punta a punta (`pnpm test:ui`, requiere `pnpm db:up`).
 *
 * Levanta su propia API (puerto 3100) contra la base `ciclo_e2e_test`, que se
 * vuelve a sembrar con los datos demo en cada corrida, y su propio servidor de
 * Angular (puerto 4300). Así no choca con `pnpm dev:api` / `pnpm dev:web` ni
 * con tu base de desarrollo.
 *
 * Usa el Chrome instalado (canal `chrome`) para no descargar navegadores: los
 * runners de GitHub ya lo traen. Con PW_CHANNEL se puede elegir otro.
 */
const API_PORT = 3100;
const WEB_PORT = 4300;
const WEB_URL = `http://localhost:${WEB_PORT}`;
const CI = !!process.env['CI'];

export default defineConfig({
  testDir: './e2e',
  // Las pruebas comparten la base: de a una, en orden.
  workers: 1,
  fullyParallel: false,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB_URL,
    channel: process.env['PW_CHANNEL'] ?? 'chrome',
    locale: 'es-AR',
    // La zona de las empresas demo: «hoy» es el mismo día para la API y el navegador.
    timezoneId: 'America/Argentina/Buenos_Aires',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chrome', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // Prepara la base (migraciones + datos demo) y levanta la API compilada.
      command: 'pnpm --filter @ciclo/api db:e2e && pnpm --filter @ciclo/api start',
      url: `http://localhost:${API_PORT}/api/v1/health/ready`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        NODE_ENV: 'test',
        PORT: String(API_PORT),
        DATABASE_URL: 'postgresql://ciclo_api:ciclo_api_dev@localhost:5432/ciclo_e2e_test',
        DATABASE_MIGRATION_URL: 'postgresql://ciclo:ciclo_dev@localhost:5432/ciclo_e2e_test',
        CORS_ORIGINS: WEB_URL,
        LOG_FORMAT: 'pretty',
        WEB_URL,
        // Los emails simulados quedan acá para que las pruebas lean el enlace.
        MAIL_OUTBOX_FILE: OUTBOX_FILE,
        AUTH_RATE_LIMIT_PER_MINUTE: '1000',
      },
    },
    {
      command: `pnpm exec ng serve --port ${WEB_PORT} --proxy-config e2e/proxy.conf.json`,
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
