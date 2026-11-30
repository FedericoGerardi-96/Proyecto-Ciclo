import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppConfig } from '../../src/config/app-config.service.js';
import { createTestApp, type TestApp } from './helpers.js';

/** Configuración real con un límite bajo de intentos, inyectada en lugar de AppConfig. */
class LowAuthLimitConfig extends AppConfig {
  override get authRateLimitPerMinute(): number {
    return 3;
  }
}

describe('Rate limiting de autenticación (integración)', () => {
  let ctx: TestApp;
  let http: App;

  beforeAll(async () => {
    ctx = await createTestApp({ config: LowAuthLimitConfig });
    http = ctx.app.getHttpServer() as App;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('bloquea con 429 al superar el límite de intentos de login por IP', async () => {
    const attempt = () =>
      request(http).post('/api/v1/auth/login').send({ email: 'nadie@ejemplo.com', password: 'una-clave-123' });

    for (let i = 0; i < 3; i++) {
      await attempt().expect(401);
    }
    const blocked = await attempt().expect(429);

    expect(blocked.body.error).toMatchObject({
      code: 'TOO_MANY_REQUESTS',
      message: 'Demasiados intentos. Esperá un minuto y volvé a intentar.',
    });
    expect(blocked.headers['retry-after-auth']).toBeDefined();
  });

  it('el límite estricto no afecta a rutas que no son de autenticación', async () => {
    for (let i = 0; i < 5; i++) {
      await request(http).get('/api/v1/health/live').expect(200);
    }
  });
});
