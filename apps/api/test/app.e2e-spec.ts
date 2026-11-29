import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

/**
 * E2E del pipeline HTTP (prefijo, versionado, headers, formato de errores).
 * SIMULACIÓN: PrismaService está reemplazado por un doble; las pruebas contra
 * PostgreSQL real viven en la suite de integración (requiere Docker).
 */
describe('API (e2e, sin base de datos)', () => {
  let app: NestExpressApplication;
  const prismaMock = {
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health/live responde 200 con un request id', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);

    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-request-id']).toMatch(/^[A-Za-z0-9._-]{8,64}$/);
  });

  it('reutiliza un X-Request-Id entrante válido y descarta uno inseguro', async () => {
    const ok = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('X-Request-Id', 'proxy-abc-12345');
    expect(ok.headers['x-request-id']).toBe('proxy-abc-12345');

    const unsafe = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('X-Request-Id', '<script>alert(1)</script>');
    expect(unsafe.headers['x-request-id']).not.toContain('<script>');

    const tooLong = 'a'.repeat(200);
    const long = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('X-Request-Id', tooLong);
    expect(long.headers['x-request-id']).not.toBe(tooLong);
  });

  it('aplica cabeceras de seguridad y oculta X-Powered-By', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/live');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('GET /api/v1/health/ready responde 200 cuando la DB contesta', async () => {
    prismaMock.$queryRaw.mockResolvedValueOnce([{ '?column?': 1 }]);
    await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200, { status: 'ok' });
  });

  it('GET /api/v1/health/ready responde 503 genérico si la DB falla', async () => {
    prismaMock.$queryRaw.mockRejectedValueOnce(new Error('connect ECONNREFUSED 127.0.0.1:5432'));
    const res = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(503);

    expect(res.body.error).toMatchObject({ code: 'SERVICE_UNAVAILABLE', message: 'Servicio no disponible' });
    expect(JSON.stringify(res.body)).not.toContain('ECONNREFUSED');
  });

  it('una ruta inexistente devuelve 404 con el formato de error estándar', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/no-existe').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
  });

  it('sin versión en la URL no hay rutas (todo vive bajo /api/v1)', async () => {
    await request(app.getHttpServer()).get('/api/health/live').expect(404);
  });

  it('CORS solo habilita orígenes configurados', async () => {
    const allowed = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('Origin', 'http://localhost:4200');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:4200');

    const denied = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('Origin', 'https://evil.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('publica la documentación OpenAPI fuera de producción', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    expect(res.body.paths).toHaveProperty('/api/v1/health/live');
  });
});
