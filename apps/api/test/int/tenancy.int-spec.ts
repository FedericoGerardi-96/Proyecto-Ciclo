import request from 'supertest';
import type { App } from 'supertest/types.js';
import {
  addMember,
  cookie,
  createTestApp,
  MEMBER_PASSWORD,
  registration,
  resetDatabase,
  sessionTokenFrom,
  type TestApp,
} from './helpers.js';

/**
 * Aislamiento multiempresa y roles (especificación §3.2, §3.4, §15.2 y HU-05).
 * Escenario: ClimaSur (propietaria Ana + coordinador + técnico) y TecnoFix
 * (propietario Bruno), con datos independientes.
 */
describe('Contexto de empresa y roles (integración con PostgreSQL)', () => {
  let ctx: TestApp;
  let http: App;

  let ana: string; // propietaria de ClimaSur
  let bruno: string; // propietario de TecnoFix
  let coordinator: string; // coordinador de ClimaSur
  let technician: string; // técnico de ClimaSur

  beforeAll(async () => {
    ctx = await createTestApp();
    http = ctx.app.getHttpServer() as App;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  const login = async (email: string, password = MEMBER_PASSWORD): Promise<string> =>
    sessionTokenFrom(await request(http).post('/api/v1/auth/login').send({ email, password }).expect(200))!;

  const get = (path: string, token: string, tenant?: string) => {
    const req = request(http).get(`/api/v1${path}`).set('Cookie', cookie(token));
    return tenant === undefined ? req : req.set('X-Tenant', tenant);
  };

  const patchSettings = (token: string, tenant: string, body: object) =>
    request(http)
      .patch('/api/v1/tenants/current/settings')
      .set('Cookie', cookie(token))
      .set('X-Tenant', tenant)
      .send(body);

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);

    const climaSur = registration({ companyName: 'ClimaSur', slug: 'climasur', email: 'ana@climasur.com' });
    ana = sessionTokenFrom(await request(http).post('/api/v1/auth/register').send(climaSur).expect(201))!;

    const tecnoFix = registration({ companyName: 'TecnoFix', slug: 'tecnofix', email: 'bruno@tecnofix.com' });
    bruno = sessionTokenFrom(await request(http).post('/api/v1/auth/register').send(tecnoFix).expect(201))!;

    coordinator = await login((await addMember(ctx, { tenantSlug: 'climasur', role: 'COORDINATOR' })).email);
    technician = await login((await addMember(ctx, { tenantSlug: 'climasur', role: 'TECHNICIAN' })).email);
  });

  describe('Resolución de la empresa activa', () => {
    it('devuelve la empresa, su identidad visual y el rol del usuario', async () => {
      const res = await get('/tenants/current', ana, 'climasur').expect(200);

      expect(res.body).toEqual({
        id: expect.any(String),
        name: 'ClimaSur',
        slug: 'climasur',
        timezone: 'America/Argentina/Buenos_Aires',
        role: 'OWNER',
        settings: {
          primaryColor: '#0F766E',
          primaryContrastColor: '#FFFFFF',
          contactEmail: null,
          contactPhone: null,
        },
      });
    });

    it('exige el header X-Tenant', async () => {
      const res = await get('/tenants/current', ana).expect(400);
      expect(res.body.error.code).toBe('TENANT_REQUIRED');
    });

    it('acepta el slug sin distinguir mayúsculas ni espacios', async () => {
      await get('/tenants/current', ana, '  ClimaSur ').expect(200);
    });

    it('exige sesión antes de mirar la empresa', async () => {
      const res = await request(http).get('/api/v1/tenants/current').set('X-Tenant', 'climasur').expect(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('una empresa ajena y una inexistente responden exactamente igual (404)', async () => {
      const foreign = await get('/tenants/current', ana, 'tecnofix').expect(404);
      const missing = await get('/tenants/current', ana, 'no-existe').expect(404);
      const malformed = await get('/tenants/current', ana, '../../admin').expect(404);

      const strip = (body: { error: object }) => ({ ...body.error, requestId: undefined });
      expect(strip(foreign.body)).toEqual({ code: 'TENANT_NOT_FOUND', message: 'Empresa no encontrada', requestId: undefined });
      expect(strip(missing.body)).toEqual(strip(foreign.body));
      expect(strip(malformed.body)).toEqual(strip(foreign.body));
    });

    it.each(['INVITED', 'DISABLED'] as const)('una membresía %s no da acceso', async (status) => {
      const { email } = await addMember(ctx, { tenantSlug: 'climasur', role: 'COORDINATOR', status });
      const token = await login(email);

      await get('/tenants/current', token, 'climasur').expect(404);
    });

    it('perder la membresía corta el acceso en el siguiente request', async () => {
      await get('/tenants/current', coordinator, 'climasur').expect(200);
      await ctx.prisma.tenantMembership.updateMany({ where: { role: 'COORDINATOR' }, data: { status: 'DISABLED' } });

      await get('/tenants/current', coordinator, 'climasur').expect(404);
    });

    it('una empresa suspendida bloquea a sus miembros con 403 TENANT_SUSPENDED', async () => {
      await ctx.prisma.tenant.update({ where: { slug: 'climasur' }, data: { status: 'SUSPENDED' } });

      const res = await get('/tenants/current', ana, 'climasur').expect(403);
      expect(res.body.error.code).toBe('TENANT_SUSPENDED');
      // A quien no es miembro no se le revela que existe ni que está suspendida.
      await get('/tenants/current', bruno, 'climasur').expect(404);
    });
  });

  describe('Configuración de marca (HU-01)', () => {
    it('la propietaria actualiza nombre, color y contacto; el contraste se recalcula', async () => {
      const res = await patchSettings(ana, 'climasur', {
        name: '  ClimaSur Servicios  ',
        primaryColor: '#ffeb3b',
        contactEmail: 'Contacto@ClimaSur.com',
        contactPhone: '+54 9 11 5555-1234',
      }).expect(200);

      expect(res.body).toMatchObject({
        name: 'ClimaSur Servicios',
        settings: {
          primaryColor: '#FFEB3B',
          primaryContrastColor: '#000000',
          contactEmail: 'contacto@climasur.com',
          contactPhone: '+54 9 11 5555-1234',
        },
      });
      await get('/tenants/current', technician, 'climasur').expect(200).expect((r) => {
        expect(r.body.settings.primaryColor).toBe('#FFEB3B');
      });
    });

    it('es una actualización parcial: lo omitido no cambia y null borra el contacto', async () => {
      await patchSettings(ana, 'climasur', { contactEmail: 'a@climasur.com', contactPhone: '1234567' }).expect(200);
      const res = await patchSettings(ana, 'climasur', { contactPhone: null }).expect(200);

      expect(res.body.name).toBe('ClimaSur');
      expect(res.body.settings).toMatchObject({ contactEmail: 'a@climasur.com', contactPhone: null });
    });

    it.each([
      ['coordinador', () => coordinator],
      ['técnico', () => technician],
    ])('el %s no puede cambiar la configuración (403 FORBIDDEN_ROLE)', async (_, token) => {
      const res = await patchSettings(token(), 'climasur', { name: 'Hackeado' }).expect(403);

      expect(res.body.error.code).toBe('FORBIDDEN_ROLE');
      expect((await ctx.prisma.tenant.findUniqueOrThrow({ where: { slug: 'climasur' } })).name).toBe('ClimaSur');
    });

    it('un propietario de otra empresa no puede modificar ClimaSur cambiando el header', async () => {
      await patchSettings(bruno, 'climasur', { name: 'Hackeado', primaryColor: '#FF0000' }).expect(404);

      const climaSur = await ctx.prisma.tenant.findUniqueOrThrow({ where: { slug: 'climasur' }, include: { settings: true } });
      expect(climaSur.name).toBe('ClimaSur');
      expect(climaSur.settings?.primaryColor).toBe('#0F766E');
    });

    it('no permite elegir la empresa desde el body ni cambiar el slug', async () => {
      const tecnoFix = await ctx.prisma.tenant.findUniqueOrThrow({ where: { slug: 'tecnofix' } });
      const res = await patchSettings(ana, 'climasur', { tenantId: tecnoFix.id, slug: 'otra', name: 'X' }).expect(422);

      expect(Object.keys(res.body.error.details.fields).sort()).toEqual(['slug', 'tenantId']);
      expect((await ctx.prisma.tenant.findUniqueOrThrow({ where: { id: tecnoFix.id } })).name).toBe('TecnoFix');
    });

    it('valida los datos', async () => {
      const res = await patchSettings(ana, 'climasur', {
        name: null,
        primaryColor: 'red',
        contactEmail: 'no-es-email',
        contactPhone: 'llamame<script>',
      }).expect(422);

      expect(Object.keys(res.body.error.details.fields).sort()).toEqual([
        'contactEmail',
        'contactPhone',
        'name',
        'primaryColor',
      ]);
    });
  });

  describe('Miembros', () => {
    it('propietaria y coordinador ven solo los miembros de su empresa', async () => {
      for (const token of [ana, coordinator]) {
        const res = await get('/tenants/current/members', token, 'climasur').expect(200);
        const emails = res.body.map((m: { user: { email: string } }) => m.user.email);

        expect(res.body.map((m: { role: string }) => m.role)).toEqual(['OWNER', 'COORDINATOR', 'TECHNICIAN']);
        expect(emails).toContain('ana@climasur.com');
        expect(emails).not.toContain('bruno@tecnofix.com');
      }
    });

    it('el técnico no puede listar miembros', async () => {
      const res = await get('/tenants/current/members', technician, 'climasur').expect(403);
      expect(res.body.error.code).toBe('FORBIDDEN_ROLE');
    });

    it('la respuesta no expone datos sensibles del usuario', async () => {
      const res = await get('/tenants/current/members', ana, 'climasur').expect(200);
      const serialized = JSON.stringify(res.body);

      expect(serialized).not.toMatch(/passwordHash|password_hash|argon2/);
    });
  });

  describe('Rol por empresa', () => {
    it('la misma persona es propietaria en una empresa y técnica en otra', async () => {
      await addMember(ctx, { tenantSlug: 'tecnofix', role: 'TECHNICIAN', email: 'ana@climasur.com' });

      await patchSettings(ana, 'climasur', { name: 'ClimaSur SRL' }).expect(200);
      const denied = await patchSettings(ana, 'tecnofix', { name: 'Hackeado' }).expect(403);
      expect(denied.body.error.code).toBe('FORBIDDEN_ROLE');

      const inTecnoFix = await get('/tenants/current', ana, 'tecnofix').expect(200);
      expect(inTecnoFix.body.role).toBe('TECHNICIAN');

      const me = await get('/me', ana).expect(200);
      expect(me.body.memberships.map((m: { tenant: { slug: string }; role: string }) => [m.tenant.slug, m.role])).toEqual([
        ['climasur', 'OWNER'],
        ['tecnofix', 'TECHNICIAN'],
      ]);
    });
  });

  it('las respuestas autenticadas no se guardan en caché', async () => {
    const res = await get('/tenants/current', ana, 'climasur').expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
  });
});
