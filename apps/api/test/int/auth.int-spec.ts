import { createHash } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import {
  cookie,
  createTestApp,
  registration,
  resetDatabase,
  sessionTokenFrom,
  setCookieHeader,
  type TestApp,
} from './helpers.js';

describe('Autenticación (integración con PostgreSQL)', () => {
  let ctx: TestApp;
  let http: App;

  beforeAll(async () => {
    ctx = await createTestApp();
    http = ctx.app.getHttpServer() as App;
  });

  beforeEach(async () => {
    await resetDatabase(ctx.admin);
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  const register = (body: object) => request(http).post('/api/v1/auth/register').send(body);
  const login = (body: object) => request(http).post('/api/v1/auth/login').send(body);
  const me = (token?: string) => {
    const req = request(http).get('/api/v1/me');
    return token ? req.set('Cookie', cookie(token)) : req;
  };

  describe('POST /auth/register', () => {
    it('crea empresa, configuración y membresía de propietario, e inicia sesión', async () => {
      const data = registration({ companyName: 'ClimaSur', slug: 'climasur', email: 'Laura@ClimaSur.com.ar' });
      const res = await register(data).expect(201);

      expect(res.body).toEqual({
        user: { id: expect.any(String), email: 'laura@climasur.com.ar', displayName: data.ownerName },
        memberships: [
          {
            id: expect.any(String),
            role: 'OWNER',
            tenant: {
              id: expect.any(String),
              name: 'ClimaSur',
              slug: 'climasur',
              status: 'ACTIVE',
              primaryColor: '#0F766E',
              primaryContrastColor: '#FFFFFF',
            },
          },
        ],
      });

      const settings = await ctx.admin.tenantSettings.findMany();
      expect(settings).toHaveLength(1);
      expect(settings[0]?.primaryColor).toBe('#0F766E');

      const token = sessionTokenFrom(res);
      expect(token).toBeDefined();
      await me(token).expect(200);
    });

    it('setea una cookie HttpOnly, SameSite=Lax, Path=/ y con vencimiento', async () => {
      const res = await register(registration()).expect(201);
      const header = setCookieHeader(res);

      expect(header).toMatch(/HttpOnly/i);
      expect(header).toMatch(/SameSite=Lax/i);
      expect(header).toMatch(/Path=\//);
      expect(header).toMatch(/Expires=/);
    });

    it('guarda solo el hash SHA-256 del token y un hash Argon2id de la contraseña', async () => {
      const data = registration();
      const token = sessionTokenFrom(await register(data).expect(201))!;

      const [session] = await ctx.admin.session.findMany();
      expect(Buffer.from(session!.tokenHash).equals(createHash('sha256').update(token).digest())).toBe(true);

      const user = await ctx.admin.user.findUniqueOrThrow({ where: { email: data.email } });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(user.passwordHash).not.toContain(data.password);
    });

    it('rechaza un slug ocupado con 409 SLUG_TAKEN sin crear el usuario', async () => {
      await register(registration({ slug: 'climasur' })).expect(201);
      const res = await register(registration({ slug: 'climasur' })).expect(409);

      expect(res.body.error).toMatchObject({ code: 'SLUG_TAKEN', details: { fields: { slug: expect.any(Array) } } });
      expect(await ctx.admin.user.count()).toBe(1);
    });

    it('rechaza un slug reservado', async () => {
      const res = await register(registration({ slug: 'admin' })).expect(409);
      expect(res.body.error.code).toBe('SLUG_TAKEN');
    });

    it('rechaza un email ya registrado (sin distinguir mayúsculas) con 409 EMAIL_TAKEN', async () => {
      await register(registration({ email: 'ana@ejemplo.com' })).expect(201);
      const res = await register(registration({ email: 'ANA@ejemplo.com' })).expect(409);

      expect(res.body.error.code).toBe('EMAIL_TAKEN');
      expect(await ctx.admin.tenant.count()).toBe(1);
    });

    it('registros simultáneos con el mismo slug: uno gana y la transacción del resto no deja restos', async () => {
      const attempts = await Promise.all(
        Array.from({ length: 5 }, () => register(registration({ slug: 'carrera' }))),
      );

      const statuses = attempts.map((r) => r.status).sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409, 409, 409, 409]);
      expect(attempts.filter((r) => r.status === 409).every((r) => r.body.error.code === 'SLUG_TAKEN')).toBe(true);
      // Atomicidad: un solo usuario, tenant, membresía y sesión.
      expect(await ctx.admin.user.count()).toBe(1);
      expect(await ctx.admin.tenant.count()).toBe(1);
      expect(await ctx.admin.tenantMembership.count()).toBe(1);
      expect(await ctx.admin.session.count()).toBe(1);
    });

    it('valida la entrada y devuelve errores por campo sin repetir los valores', async () => {
      const res = await register({
        companyName: '  ',
        slug: '-Mal-',
        ownerName: 'Ana',
        email: 'no-es-email',
        password: 'corta',
      }).expect(422);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(Object.keys(res.body.error.details.fields).sort()).toEqual(['companyName', 'email', 'password', 'slug']);
      expect(JSON.stringify(res.body)).not.toContain('corta');
    });

    it('rechaza campos no declarados (p. ej. intentar elegir el rol)', async () => {
      const res = await register({ ...registration(), role: 'OWNER', tenantId: 'x' }).expect(422);
      expect(res.body.error.details.fields).toHaveProperty('role');
      expect(res.body.error.details.fields).toHaveProperty('tenantId');
    });
  });

  describe('POST /auth/login', () => {
    it('inicia sesión con email sin distinguir mayúsculas y devuelve /me', async () => {
      const data = registration({ email: 'ana@ejemplo.com' });
      await register(data).expect(201);

      const res = await login({ email: '  ANA@ejemplo.com ', password: data.password }).expect(200);
      expect(res.body.user.email).toBe('ana@ejemplo.com');
      await me(sessionTokenFrom(res)).expect(200);
    });

    it('responde igual a contraseña incorrecta y a usuario inexistente', async () => {
      const data = registration();
      await register(data).expect(201);

      const wrongPassword = await login({ email: data.email, password: 'otra-clave-123' }).expect(401);
      const unknownUser = await login({ email: 'nadie@ejemplo.com', password: 'otra-clave-123' }).expect(401);

      for (const res of [wrongPassword, unknownUser]) {
        expect(res.body.error).toMatchObject({ code: 'INVALID_CREDENTIALS', message: 'Email o contraseña incorrectos' });
        expect(res.headers['set-cookie']).toBeUndefined();
      }
    });

    it('emite un token nuevo y revoca el que traía el navegador (anti fijación de sesión)', async () => {
      const data = registration();
      const first = sessionTokenFrom(await register(data).expect(201))!;

      const res = await login({ email: data.email, password: data.password })
        .set('Cookie', cookie(first))
        .expect(200);
      const second = sessionTokenFrom(res)!;

      expect(second).not.toBe(first);
      await me(first).expect(401);
      await me(second).expect(200);
    });

    it('permite varias sesiones simultáneas (p. ej. celular y computadora)', async () => {
      const data = registration();
      const a = sessionTokenFrom(await register(data).expect(201))!;
      const b = sessionTokenFrom(await login({ email: data.email, password: data.password }).expect(200))!;

      await me(a).expect(200);
      await me(b).expect(200);
    });
  });

  describe('POST /auth/logout', () => {
    it('revoca la sesión en el servidor y borra la cookie', async () => {
      const token = sessionTokenFrom(await register(registration()).expect(201))!;

      const res = await request(http).post('/api/v1/auth/logout').set('Cookie', cookie(token)).expect(204);
      expect(setCookieHeader(res)).toMatch(/Expires=Thu, 01 Jan 1970/);

      await me(token).expect(401);
      expect(await ctx.admin.session.count()).toBe(0);
    });

    it('es idempotente sin sesión', async () => {
      await request(http).post('/api/v1/auth/logout').expect(204);
    });
  });

  describe('GET /me y sesiones', () => {
    it('exige sesión (deny-by-default)', async () => {
      const res = await me().expect(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('rechaza tokens inventados o con formato inválido', async () => {
      await me('A'.repeat(43)).expect(401);
      await me('no-es-un-token').expect(401);
      await me("' OR 1=1 --").expect(401);
    });

    it('rechaza una sesión vencida (absoluta) y la elimina', async () => {
      const token = sessionTokenFrom(await register(registration()).expect(201))!;
      await ctx.admin.$executeRawUnsafe(
        `UPDATE sessions SET created_at = now() - interval '31 days', expires_at = now() - interval '1 day'`,
      );

      await me(token).expect(401);
      expect(await ctx.admin.session.count()).toBe(0);
    });

    it('rechaza una sesión inactiva por más de 7 días', async () => {
      const token = sessionTokenFrom(await register(registration()).expect(201))!;
      await ctx.admin.$executeRawUnsafe(`UPDATE sessions SET last_used_at = now() - interval '8 days'`);

      await me(token).expect(401);
    });

    it('actualiza last_used_at con baja frecuencia', async () => {
      const token = sessionTokenFrom(await register(registration()).expect(201))!;
      await ctx.admin.$executeRawUnsafe(`UPDATE sessions SET last_used_at = now() - interval '10 minutes'`);

      await me(token).expect(200);
      const [session] = await ctx.admin.session.findMany();
      expect(Date.now() - session!.lastUsedAt.getTime()).toBeLessThan(60_000);
    });

    it('solo devuelve las empresas del usuario autenticado', async () => {
      const a = sessionTokenFrom(await register(registration({ slug: 'climasur' })).expect(201))!;
      await register(registration({ slug: 'tecnofix' })).expect(201);

      const res = await me(a).expect(200);
      expect(res.body.memberships.map((m: { tenant: { slug: string } }) => m.tenant.slug)).toEqual(['climasur']);
    });

    it('no lista membresías deshabilitadas', async () => {
      const token = sessionTokenFrom(await register(registration()).expect(201))!;
      await ctx.admin.tenantMembership.updateMany({ data: { status: 'DISABLED' } });

      const res = await me(token).expect(200);
      expect(res.body.memberships).toEqual([]);
    });
  });

  describe('Protección CSRF por origen', () => {
    it('rechaza un login desde un origen no permitido', async () => {
      const data = registration();
      await register(data).expect(201);

      const res = await login({ email: data.email, password: data.password })
        .set('Origin', 'https://evil.example')
        .expect(403);
      expect(res.body.error.code).toBe('FORBIDDEN_ORIGIN');
    });

    it('acepta el origen del frontend configurado', async () => {
      await register(registration()).set('Origin', 'http://localhost:4200').expect(201);
    });
  });
});
