import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DEMO_COMPANIES, DEMO_PASSWORD, DEMO_PEOPLE, seedDemo } from '../../prisma/demo-seed.js';
import { PasswordService } from '../../src/modules/auth/password.service.js';
import { cookie, createTestApp, registration, resetDatabase, sessionTokenFrom, type TestApp } from './helpers.js';

/**
 * Entregable del Hito 1 (especificación §16): dos empresas demo
 * independientes, con marca distinta y sesión funcional, usadas a través de
 * la API real (con RLS), igual que las usará el frontend.
 */
describe('Datos demo (integración con PostgreSQL)', () => {
  let ctx: TestApp;
  let http: App;

  const seed = () => seedDemo(ctx.admin, (password) => ctx.app.get(PasswordService).hash(password));

  const login = async (email: string, expected = 200) => {
    const res = await request(http).post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD }).expect(expected);
    return {
      token: sessionTokenFrom(res),
      body: res.body as { memberships: { role: string; tenant: { slug: string; primaryColor: string } }[] },
    };
  };

  const get = (path: string, token: string, tenant: string) =>
    request(http).get(`/api/v1${path}`).set('Cookie', cookie(token)).set('X-Tenant', tenant);

  beforeAll(async () => {
    ctx = await createTestApp();
    http = ctx.app.getHttpServer() as App;
    await resetDatabase(ctx.admin);
    await seed();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('cada empresa tiene su propia marca', async () => {
    const ana = await login('ana@climasur.example');
    const bruno = await login('bruno@frionorte.example');

    const climaSur = await get('/tenants/current', ana.token!, 'climasur').expect(200);
    const frioNorte = await get('/tenants/current', bruno.token!, 'frionorte').expect(200);

    expect(climaSur.body.settings.primaryColor).toBe('#0E7490');
    expect(frioNorte.body.settings.primaryColor).toBe('#B45309');
    expect(climaSur.body.settings.primaryContrastColor).toBe('#FFFFFF');
    expect(frioNorte.body.timezone).toBe('America/Argentina/Cordoba');
  });

  it('las empresas están aisladas entre sí', async () => {
    const ana = await login('ana@climasur.example');
    expect(ana.body.memberships.map((m) => m.tenant.slug)).toEqual(['climasur']);
    await get('/tenants/current', ana.token!, 'frionorte').expect(404);
  });

  it('una persona en dos empresas tiene un rol distinto en cada una', async () => {
    const lucia = await login('lucia@tecnica.example');
    const roles = Object.fromEntries(lucia.body.memberships.map((m) => [m.tenant.slug, m.role]));
    expect(roles).toEqual({ climasur: 'TECHNICIAN', frionorte: 'COORDINATOR' });
    // El selector de empresa muestra cada una con su color.
    expect(lucia.body.memberships.map((m) => m.tenant.primaryColor)).toEqual(['#0E7490', '#B45309']);

    await get('/tenants/current/members', lucia.token!, 'climasur').expect(403);
    const members = await get('/tenants/current/members', lucia.token!, 'frionorte').expect(200);
    expect(members.body).toHaveLength(3);
  });

  it('la invitación pendiente no puede iniciar sesión', async () => {
    await login('martin@frionorte.example', 401);
  });

  it('cada empresa tiene sus clientes, sedes y equipos, incluido uno con datos incompletos', async () => {
    const counts = await ctx.admin.tenant.findMany({
      where: { slug: { in: DEMO_COMPANIES.map((c) => c.slug) } },
      orderBy: { slug: 'asc' },
      select: { slug: true, _count: { select: { customers: true, customerSites: true, equipment: true } } },
    });
    expect(counts).toEqual([
      { slug: 'climasur', _count: { customers: 3, customerSites: 4, equipment: 6 } },
      { slug: 'frionorte', _count: { customers: 2, customerSites: 3, equipment: 5 } },
    ]);

    // HU-02: un equipo viejo sin marca, modelo, serie ni capacidad.
    const incomplete = await ctx.admin.equipment.findFirst({
      where: { tenant: { slug: 'climasur' }, brand: null, serialNumber: null, capacityValue: null },
      select: { site: { select: { customer: { select: { displayName: true } } } } },
    });
    expect(incomplete?.site.customer.displayName).toBe('Juan Pérez');
  });

  it('es idempotente y no toca datos que no son demo', async () => {
    await request(http).post('/api/v1/auth/register').send(registration({ slug: 'real-sa' })).expect(201);

    await seed();

    expect(await ctx.admin.tenant.count()).toBe(DEMO_COMPANIES.length + 1);
    expect(await ctx.admin.user.count()).toBe(DEMO_PEOPLE.length + 1);
    expect(await ctx.admin.tenant.findUnique({ where: { slug: 'real-sa' } })).not.toBeNull();
    await login('ana@climasur.example');
  });
});
