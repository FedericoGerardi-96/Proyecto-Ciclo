import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DEMO_COMPANIES, DEMO_PASSWORD, DEMO_PEOPLE, seedDemo } from '../../prisma/demo-seed.js';
import { dateFromDb } from '../../src/common/local-date.js';
import { PasswordService } from '../../src/modules/auth/password.service.js';
import { maintenanceTiming } from '../../src/modules/maintenance/domain/maintenance-plan.js';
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
    // Bruno y Lucía; Martín todavía es una invitación pendiente.
    expect(members.body).toHaveLength(2);
  });

  it('la invitación pendiente no tiene cuenta y su enlace se puede aceptar', async () => {
    await login('martin@frionorte.example', 401);
    const [invitation] = await seed();
    expect(invitation).toMatchObject({ slug: 'frionorte', email: 'martin@frionorte.example' });

    const preview = await request(http).post('/api/v1/invitations/preview').send({ token: invitation!.token }).expect(200);
    expect(preview.body).toMatchObject({ role: 'TECHNICIAN', invitedBy: 'Bruno Sosa', accountExists: false });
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

  it('cada empresa tiene órdenes en todos los estados, con visitas de hoy para el técnico', async () => {
    const orders = await ctx.admin.workOrder.findMany({
      where: { tenant: { slug: 'climasur' } },
      select: {
        number: true,
        status: true,
        scheduledDate: true,
        assignee: { select: { user: { select: { email: true } } } },
        _count: { select: { checklist: true, events: true } },
      },
      orderBy: { number: 'asc' },
    });
    expect(orders.map((o) => o.number)).toEqual(orders.map((_, i) => i + 1));
    expect(new Set(orders.map((o) => o.status))).toEqual(
      new Set(['DRAFT', 'SCHEDULED', 'IN_PROGRESS', 'ON_HOLD', 'WAITING_APPROVAL', 'COMPLETED', 'CANCELLED']),
    );
    // Cada orden tiene checklist y al menos el evento de alta.
    for (const order of orders) {
      expect(order._count.checklist).toBeGreaterThan(0);
      expect(order._count.events).toBeGreaterThan(0);
    }

    // «Hoy» en la zona de la empresa, el mismo día en que corrió el seed.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
    const diegoToday = orders.filter(
      (o) =>
        o.assignee?.user.email === 'diego@climasur.example' && o.scheduledDate?.toISOString().slice(0, 10) === today,
    );
    expect(diegoToday.length).toBeGreaterThanOrEqual(2);

    // El contador sigue después de la última orden demo.
    const counter = await ctx.admin.tenantCounter.findFirstOrThrow({ where: { tenant: { slug: 'climasur' } } });
    expect(counter.value).toBe(orders.length);
  });

  it('cada empresa tiene próximos mantenimientos vencidos, próximos, más adelante, confirmados y descartados', async () => {
    const plans = await ctx.admin.maintenancePlan.findMany({
      where: { tenant: { slug: 'climasur' } },
      select: {
        status: true,
        dueOn: true,
        equipmentId: true,
        sourceWorkOrder: { select: { number: true, equipmentId: true } },
        confirmedWorkOrder: { select: { number: true, equipmentId: true, serviceType: true } },
        contacts: { select: { outcome: true, contactedAt: true }, orderBy: { contactedAt: 'asc' } },
      },
    });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
    const timings = plans.map((p) => maintenanceTiming({ status: p.status, dueOn: dateFromDb(p.dueOn) }, today)?.timing ?? p.status);
    expect(timings.sort()).toEqual(['CONFIRMED', 'DISMISSED', 'LATER', 'OVERDUE', 'UPCOMING']);

    // El confirmado creó una orden de mantenimiento nueva para el mismo equipo, después del último contacto.
    const confirmed = plans.find((p) => p.status === 'CONFIRMED')!;
    expect(confirmed.confirmedWorkOrder).toMatchObject({ number: 8, equipmentId: confirmed.equipmentId, serviceType: 'PREVENTIVE_MAINTENANCE' });
    expect(confirmed.contacts.map((c) => c.outcome)).toEqual(['CALL_BACK', 'CONFIRMED']);
    // El sugerido al finalizar una orden es del mismo equipo.
    const suggested = plans.find((p) => p.sourceWorkOrder)!;
    expect(suggested.sourceWorkOrder).toEqual({ number: 1, equipmentId: suggested.equipmentId });
    // Ningún contacto quedó en el futuro.
    for (const c of plans.flatMap((p) => p.contacts)) expect(c.contactedAt.getTime()).toBeLessThanOrEqual(Date.now());

    expect(
      await ctx.admin.maintenancePlan.count({ where: { tenant: { slug: 'frionorte' }, status: 'PENDING' } }),
    ).toBe(2);
  });

  it('es idempotente y no toca datos que no son demo', async () => {
    await request(http).post('/api/v1/auth/register').send(registration({ slug: 'real-sa' })).expect(201);

    await seed();

    expect(await ctx.admin.tenant.count()).toBe(DEMO_COMPANIES.length + 1);
    expect(await ctx.admin.user.count()).toBe(DEMO_PEOPLE.filter((p) => !p.invited).length + 1);
    expect(await ctx.admin.tenant.findUnique({ where: { slug: 'real-sa' } })).not.toBeNull();
    await login('ana@climasur.example');
  });
});
