import request from 'supertest';
import type { App } from 'supertest/types.js';
import { todayIn } from '../../src/common/local-date.js';
import type { DashboardResponse } from '../../src/modules/dashboard/dashboard.dto.js';
import {
  addDays,
  addMonths,
} from '../../src/modules/maintenance/domain/maintenance-plan.js';
import type {
  ConfirmMaintenanceResponse,
  EquipmentMaintenanceResponse,
  MaintenanceListResponse,
  MaintenancePlanResponse,
  PlansResultResponse,
  ProposeMaintenanceResponse,
  SiteMaintenanceResponse,
} from '../../src/modules/maintenance/dto/maintenance.dto.js';
import type { WorkOrderResponse } from '../../src/modules/work-orders/dto/work-orders.dto.js';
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
 * API del próximo mantenimiento y del inicio (Hito 4, incremento 2).
 * Escenario: ClimaSur (Ana propietaria, un coordinador y un técnico) con un
 * cliente de dos equipos en una sede y otro en otra; Frío Norte (Bruno).
 */
const NOWHERE = '019b0000-0000-7000-8000-000000000000';
const TIMEZONE = 'America/Argentina/Buenos_Aires';

/** Día de la empresa, corrido `days`. */
const day = (days = 0): string => addDays(todayIn(TIMEZONE), days);

type Method = 'get' | 'post' | 'patch' | 'put';

interface Place {
  customerId: string;
  siteId: string;
  equipmentId: string;
}

describe('Próximo mantenimiento: API (integración con PostgreSQL)', () => {
  let ctx: TestApp;
  let http: App;

  let bruno: string;
  let coordinator: string;
  let technician: string;
  let diegoId: string;

  let casa: Place; // Juan Pérez, Casa: split BGH
  let surreyId: string; // segundo equipo de la misma sede
  let local: Place; // Panadería La Espiga
  let foreign: Place; // Sofía Herrera (Frío Norte)

  beforeAll(async () => {
    ctx = await createTestApp();
    http = ctx.app.getHttpServer() as App;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  const login = async (email: string): Promise<string> =>
    sessionTokenFrom(
      await request(http)
        .post('/api/v1/auth/login')
        .send({ email, password: MEMBER_PASSWORD })
        .expect(200),
    )!;

  const register = async (companyName: string, slug: string, email: string) =>
    sessionTokenFrom(
      await request(http)
        .post('/api/v1/auth/register')
        .send(registration({ companyName, slug, email }))
        .expect(201),
    )!;

  /** Request autenticado con empresa activa (por defecto, el coordinador en ClimaSur). */
  const api = (token = coordinator, tenant = 'climasur') => {
    const send = (method: Method, path: string, body?: object) =>
      request(http)
        [method](`/api/v1${path}`)
        .set('Cookie', cookie(token))
        .set('X-Tenant', tenant)
        .send(body);
    return {
      get: (path: string) => send('get', path),
      post: (path: string, body: object) => send('post', path, body),
      patch: (path: string, body: object) => send('patch', path, body),
      put: (path: string, body: object) => send('put', path, body),
    };
  };

  const createPlace = async (
    displayName: string,
    streetAddress: string,
    equipment: Record<string, unknown>,
    client = api(),
  ): Promise<Place> => {
    const customer = await client
      .post('/customers', {
        type: 'PERSON',
        displayName,
        contactPhone: '+54 11 5555-0111',
        site: { name: 'Casa', streetAddress, locality: 'CABA' },
      })
      .expect(201);
    const siteId = customer.body.sites[0].id as string;
    return {
      customerId: customer.body.id as string,
      siteId,
      equipmentId: await addEquipment(siteId, equipment, client),
    };
  };

  const addEquipment = async (
    customerSiteId: string,
    data: Record<string, unknown>,
    client = api(),
  ): Promise<string> =>
    (
      await client
        .post('/equipment', { customerSiteId, type: 'SPLIT', ...data })
        .expect(201)
    ).body.id;

  const propose = async (
    equipmentId: string,
    data: Record<string, unknown>,
    client = api(),
  ): Promise<MaintenancePlanResponse> =>
    (
      (
        await client
          .post('/maintenance-plans', { equipmentId, ...data })
          .expect(201)
      ).body as ProposeMaintenanceResponse
    ).plan;

  const ref = ({ id, version }: MaintenancePlanResponse) => ({ id, version });

  const list = async (query = ''): Promise<MaintenanceListResponse> =>
    (await api().get(`/maintenance-plans?${query}`).expect(200)).body;

  const site = async (siteId: string): Promise<SiteMaintenanceResponse> =>
    (await api().get(`/maintenance-plans/sites/${siteId}`).expect(200)).body;

  const equipment = async (id: string): Promise<EquipmentMaintenanceResponse> =>
    (await api().get(`/equipment/${id}/maintenance`).expect(200)).body;

  /** Orden agendada hoy para el técnico, empezada, con el checklist completo y resultado. */
  const readyToFinish = async (
    equipmentId: string | null,
    siteId = casa.siteId,
  ): Promise<WorkOrderResponse> => {
    const order = (
      await api()
        .post('/work-orders', {
          customerSiteId: siteId,
          equipmentId,
          serviceType: 'OTHER',
          description: 'Limpieza',
          scheduledDate: day(),
          assigneeId: diegoId,
        })
        .expect(201)
    ).body as WorkOrderResponse;
    const started = (
      await api()
        .post(`/work-orders/${order.id}/transitions`, {
          version: order.version,
          to: 'IN_PROGRESS',
        })
        .expect(200)
    ).body as WorkOrderResponse;
    for (const item of started.checklist) {
      await api()
        .put(`/work-orders/${order.id}/checklist/${item.id}`, { done: true })
        .expect(200);
    }
    await api()
      .put(`/work-orders/${order.id}/report`, {
        resultSummary: 'Todo en orden',
      })
      .expect(200);
    return started;
  };

  beforeEach(async () => {
    await resetDatabase(ctx.admin);
    await register('ClimaSur', 'climasur', 'ana@climasur.com');
    bruno = await register('Frío Norte', 'frionorte', 'bruno@frionorte.com');
    coordinator = await login(
      (await addMember(ctx, { tenantSlug: 'climasur', role: 'COORDINATOR' }))
        .email,
    );
    const diego = await addMember(ctx, {
      tenantSlug: 'climasur',
      role: 'TECHNICIAN',
    });
    technician = await login(diego.email);
    diegoId = (
      await ctx.admin.tenantMembership.findFirstOrThrow({
        where: { user: { email: diego.email } },
      })
    ).id;

    casa = await createPlace('Juan Pérez', 'Av. Cabildo 2150', {
      brand: 'BGH',
      location: 'Living',
    });
    surreyId = await addEquipment(casa.siteId, {
      brand: 'Surrey',
      location: 'Dormitorio',
    });
    local = await createPlace('Panadería La Espiga', 'Av. Mitre 845', {
      type: 'REFRIGERATION',
      location: 'Cámara de frío',
    });
    foreign = await createPlace(
      'Sofía Herrera',
      'Av. Colón 1200',
      { brand: 'Samsung' },
      api(bruno, 'frionorte'),
    );
  });

  describe('sugerir y cambiar la fecha', () => {
    it('crea el plan desde el equipo, con fecha o en meses', async () => {
      const plan = await propose(casa.equipmentId, {
        intervalMonths: 6,
        note: 'Filtros muy sucios',
      });
      expect(plan).toMatchObject({
        status: 'PENDING',
        dueOn: addMonths(day(), 6),
        intervalMonths: 6,
        timing: 'LATER',
        note: 'Filtros muy sucios',
        sourceWorkOrder: null,
        confirmedWorkOrder: null,
        lastContact: null,
        openWorkOrder: null,
        allowedActions: ['CONTACT', 'CONFIRM', 'RESCHEDULE', 'DISMISS'],
        version: 1,
        equipment: { id: casa.equipmentId, brand: 'BGH' },
      });
      expect(
        await propose(local.equipmentId, { dueOn: day(-17) }),
      ).toMatchObject({ timing: 'OVERDUE', daysUntil: -17 });
    });

    it('si el equipo ya tiene uno abierto, lo reemplaza y avisa la fecha anterior', async () => {
      const first = await propose(casa.equipmentId, { dueOn: day(60) });
      const res = await api()
        .post('/maintenance-plans', {
          equipmentId: casa.equipmentId,
          dueOn: day(20),
        })
        .expect(201);
      const body = res.body as ProposeMaintenanceResponse;
      expect(body.replacedDueOn).toBe(day(60));
      expect(body.plan).toMatchObject({
        id: first.id,
        dueOn: day(20),
        intervalMonths: null,
        timing: 'UPCOMING',
        version: 2,
      });
    });

    it('dos sugerencias simultáneas dejan un solo plan abierto', async () => {
      const results = await Promise.all(
        [30, 40, 50].map((days) =>
          api().post('/maintenance-plans', {
            equipmentId: casa.equipmentId,
            dueOn: day(days),
          }),
        ),
      );
      expect(results.map((r) => r.status)).toEqual([201, 201, 201]);
      const open = await ctx.admin.maintenancePlan.count({
        where: { equipmentId: casa.equipmentId },
      });
      expect(open).toBe(1);
    });

    it('rechaza fechas fuera de rango o sin fecha ni meses', async () => {
      const post = (data: object) =>
        api().post('/maintenance-plans', {
          equipmentId: casa.equipmentId,
          ...data,
        });
      expect(
        (await post({}).expect(422)).body.error.details.fields.dueOn,
      ).toContain('Indicá la fecha o en cuántos meses');
      await post({ dueOn: day(-400) }).expect(422);
      await post({ dueOn: addMonths(day(), 61) }).expect(422);
      await post({ intervalMonths: 0 }).expect(422);
      await post({ dueOn: '2026-02-30' }).expect(422);
      await post({ dueOn: day(30), tenantId: NOWHERE }).expect(422);
    });

    it('cambia fecha, intervalo y nota, con control de versión', async () => {
      const plan = await propose(casa.equipmentId, { intervalMonths: 3 });
      const updated = (
        await api()
          .patch(`/maintenance-plans/${plan.id}`, {
            version: 1,
            dueOn: day(10),
            note: 'Pidió que sea a la mañana',
          })
          .expect(200)
      ).body as MaintenancePlanResponse;
      expect(updated).toMatchObject({
        dueOn: day(10),
        intervalMonths: 3,
        note: 'Pidió que sea a la mañana',
        version: 2,
      });
      const conflict = await api()
        .patch(`/maintenance-plans/${plan.id}`, { version: 1, dueOn: day(11) })
        .expect(409);
      expect(conflict.body.error.code).toBe('MAINTENANCE_PLAN_CHANGED');
    });
  });

  describe('contactar, confirmar y descartar', () => {
    it('registra un contacto en varios equipos de la sede a la vez', async () => {
      const bgh = await propose(casa.equipmentId, { dueOn: day(5) });
      const surrey = await propose(surreyId, { dueOn: day(8) });
      const contactedAt = new Date(Date.now() - 2 * 86_400_000).toISOString();
      const { plans } = (
        await api()
          .post('/maintenance-plans/contacts', {
            plans: [ref(surrey), ref(bgh)],
            channel: 'PHONE',
            outcome: 'CALL_BACK',
            contactedAt,
            note: 'Que llamemos la semana que viene',
          })
          .expect(201)
      ).body as PlansResultResponse;
      expect(plans.map((plan) => plan.id)).toEqual([surrey.id, bgh.id]);
      for (const plan of plans) {
        expect(plan).toMatchObject({
          status: 'CONTACTED',
          version: 2,
          lastContact: {
            channel: 'PHONE',
            outcome: 'CALL_BACK',
            contactedAt,
            note: 'Que llamemos la semana que viene',
          },
        });
      }
      const { group } = await site(casa.siteId);
      expect(group.recentContact).toBe(true);
    });

    it('no registra «Confirmó» suelto, ni contactos futuros, ni de sedes distintas', async () => {
      const bgh = await propose(casa.equipmentId, { dueOn: day(5) });
      const camara = await propose(local.equipmentId, { dueOn: day(5) });
      const contact = (data: object) =>
        api().post('/maintenance-plans/contacts', {
          plans: [ref(bgh)],
          channel: 'WHATSAPP',
          outcome: 'NO_ANSWER',
          ...data,
        });
      await contact({ outcome: 'CONFIRMED' }).expect(422);
      await contact({
        contactedAt: new Date(Date.now() + 3_600_000).toISOString(),
      }).expect(422);
      const sites = await contact({ plans: [ref(bgh), ref(camara)] }).expect(
        422,
      );
      expect(sites.body.error.code).toBe('PLANS_FROM_DIFFERENT_SITES');
      await contact({ plans: [ref(bgh), ref(bgh)] }).expect(422);
    });

    it('confirma: crea una orden preventiva agendada por equipo y cierra los planes', async () => {
      const bgh = await propose(casa.equipmentId, { dueOn: day(5) });
      const surrey = await propose(surreyId, { dueOn: day(8) });
      const result = (
        await api()
          .post('/maintenance-plans/confirm', {
            plans: [ref(bgh), ref(surrey)],
            description: 'Mantenimiento preventivo sugerido.',
            scheduledDate: day(4),
            windowStart: '09:00',
            windowEnd: '11:00',
            assigneeId: diegoId,
            contact: { channel: 'WHATSAPP' },
          })
          .expect(201)
      ).body as ConfirmMaintenanceResponse;
      expect(result.workOrders).toMatchObject([
        {
          number: 1,
          status: 'SCHEDULED',
          serviceType: 'PREVENTIVE_MAINTENANCE',
          equipment: { id: casa.equipmentId },
          site: { id: casa.siteId },
          assignee: { id: diegoId },
          windowStart: '09:00',
        },
        { number: 2, equipment: { id: surreyId } },
      ]);
      expect(result.plans[0]).toMatchObject({
        id: bgh.id,
        status: 'CONFIRMED',
        timing: null,
        allowedActions: [],
        confirmedWorkOrder: { number: 1, scheduledDate: day(4) },
        lastContact: { outcome: 'CONFIRMED', channel: 'WHATSAPP' },
      });

      const order = (
        await api().get(`/work-orders/${result.workOrders[0]!.id}`).expect(200)
      ).body as WorkOrderResponse;
      expect(order.fromMaintenancePlan).toEqual({
        id: bgh.id,
        dueOn: day(5),
      });
      expect(order.nextMaintenance).toBeNull();
      expect(order.checklist).toHaveLength(7);

      const card = await equipment(casa.equipmentId);
      expect(card.current).toMatchObject({
        id: bgh.id,
        status: 'CONFIRMED',
        contacts: [{ outcome: 'CONFIRMED' }],
      });
      expect(card.previous).toEqual([]);
    });

    it('confirma sin agendar y sin contacto', async () => {
      const bgh = await propose(casa.equipmentId, { dueOn: day(5) });
      const result = (
        await api()
          .post('/maintenance-plans/confirm', {
            plans: [ref(bgh)],
            description: 'Mantenimiento',
          })
          .expect(201)
      ).body as ConfirmMaintenanceResponse;
      expect(result.workOrders[0]).toMatchObject({
        status: 'DRAFT',
        assignee: null,
      });
      expect(result.plans[0]!.lastContact).toBeNull();
    });

    it('dos confirmaciones simultáneas crean una sola orden', async () => {
      const bgh = await propose(casa.equipmentId, { dueOn: day(5) });
      const confirm = () =>
        api().post('/maintenance-plans/confirm', {
          plans: [ref(bgh)],
          description: 'Mantenimiento',
        });
      const results = await Promise.all([confirm(), confirm()]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);
      expect(await ctx.admin.workOrder.count()).toBe(1);
    });

    it('descarta con el motivo y el contacto «No quiere»', async () => {
      const bgh = await propose(casa.equipmentId, { dueOn: day(5) });
      await api()
        .post('/maintenance-plans/dismiss', {
          plans: [ref(bgh)],
          reason: ' ',
        })
        .expect(422);
      const { plans } = (
        await api()
          .post('/maintenance-plans/dismiss', {
            plans: [ref(bgh)],
            reason: 'Lo hace otra empresa',
            contact: { channel: 'PHONE', note: 'Lo hace otra empresa' },
          })
          .expect(200)
      ).body as PlansResultResponse;
      expect(plans[0]).toMatchObject({
        status: 'DISMISSED',
        dismissReason: 'Lo hace otra empresa',
        lastContact: { outcome: 'DECLINED', channel: 'PHONE' },
      });

      const closed = await api()
        .post('/maintenance-plans/contacts', {
          plans: [ref(plans[0]!)],
          channel: 'PHONE',
          outcome: 'NO_ANSWER',
        })
        .expect(409);
      expect(closed.body.error.code).toBe('MAINTENANCE_PLAN_CLOSED');

      // Se puede volver a sugerir: es un plan nuevo.
      const again = await propose(casa.equipmentId, { dueOn: day(90) });
      expect(again.id).not.toBe(bgh.id);
      const card = await equipment(casa.equipmentId);
      expect(card.current!.id).toBe(again.id);
      expect(card.previous).toMatchObject([
        { id: bgh.id, dismissReason: 'Lo hace otra empresa' },
      ]);
    });
  });

  describe('sugerir al finalizar una visita', () => {
    it('el técnico finaliza y deja sugerido el próximo', async () => {
      const order = await readyToFinish(casa.equipmentId);
      const visit = await api(technician)
        .post(`/my-visits/${order.id}/transitions`, {
          version: order.version,
          to: 'COMPLETED',
          nextMaintenance: { intervalMonths: 6 },
        })
        .expect(200);
      expect(visit.body.status).toBe('COMPLETED');
      expect(visit.body.nextMaintenanceDue).toBe(addMonths(day(), 6));
      // El técnico ve solo la fecha.
      expect(visit.body).not.toHaveProperty('nextMaintenance');

      const card = await equipment(casa.equipmentId);
      expect(card.current).toMatchObject({
        status: 'PENDING',
        intervalMonths: 6,
        sourceWorkOrder: { id: order.id, number: order.number },
        createdBy: { id: diegoId },
      });
    });

    it('reemplaza el que ya tenía y la oficina lo ve en la orden', async () => {
      const plan = await propose(casa.equipmentId, { dueOn: day(20) });
      const order = await readyToFinish(casa.equipmentId);
      const detail = (await api().get(`/work-orders/${order.id}`).expect(200))
        .body as WorkOrderResponse;
      expect(detail.nextMaintenance).toEqual({ id: plan.id, dueOn: day(20) });

      const done = (
        await api()
          .post(`/work-orders/${order.id}/transitions`, {
            version: order.version,
            to: 'COMPLETED',
            nextMaintenance: { dueOn: day(200) },
          })
          .expect(200)
      ).body as WorkOrderResponse;
      expect(done.nextMaintenance).toEqual({ id: plan.id, dueOn: day(200) });
    });

    it('rechaza sin equipo, con fecha de hoy o fuera de finalizar, y no cambia nada', async () => {
      const noEquipment = await readyToFinish(null);
      const missing = await api()
        .post(`/work-orders/${noEquipment.id}/transitions`, {
          version: noEquipment.version,
          to: 'COMPLETED',
          nextMaintenance: { intervalMonths: 6 },
        })
        .expect(422);
      expect(missing.body.error.details.fields).toHaveProperty(
        'nextMaintenance',
      );

      const order = await readyToFinish(casa.equipmentId);
      const past = await api(technician)
        .post(`/my-visits/${order.id}/transitions`, {
          version: order.version,
          to: 'COMPLETED',
          nextMaintenance: { dueOn: day() },
        })
        .expect(422);
      expect(past.body.error.details.fields).toHaveProperty([
        'nextMaintenance.dueOn',
      ]);
      await api()
        .post(`/work-orders/${order.id}/transitions`, {
          version: order.version,
          to: 'ON_HOLD',
          reason: 'Falta un repuesto',
          nextMaintenance: { intervalMonths: 6 },
        })
        .expect(422);

      const still = (await api().get(`/work-orders/${order.id}`).expect(200))
        .body as WorkOrderResponse;
      expect(still.status).toBe('IN_PROGRESS');
      expect(await ctx.admin.maintenancePlan.count()).toBe(0);
    });
  });

  describe('listado agrupado por sede', () => {
    let bgh: MaintenancePlanResponse;

    beforeEach(async () => {
      bgh = await propose(casa.equipmentId, { dueOn: day(5) });
      await propose(surreyId, { dueOn: day(200) });
      await propose(local.equipmentId, { dueOn: day(-17) });
    });

    it('para contactar: vencidos y próximos, los más urgentes primero, con lo que se puede ofrecer', async () => {
      const result = await list();
      expect(result.today).toBe(day());
      expect(result.counts).toEqual({
        toContact: 2,
        toContactOverdue: 1,
        later: 1,
        confirmed: 0,
        dismissed: 0,
      });
      expect(result).toMatchObject({ total: 2, plansTotal: 2 });
      expect(result.items.map((g) => g.customer.displayName)).toEqual([
        'Panadería La Espiga',
        'Juan Pérez',
      ]);
      expect(result.items[1]).toMatchObject({
        site: { name: 'Casa', streetAddress: 'Av. Cabildo 2150' },
        customer: { contactPhone: '+54 11 5555-0111' },
        plans: [{ id: bgh.id }],
        offer: [{ equipment: { brand: 'Surrey' } }],
        recentContact: false,
        lastContact: null,
      });
      expect(result.nextLater).toMatchObject({
        dueOn: day(200),
        customerName: 'Juan Pérez',
      });
    });

    it('filtra por vencimiento, pestaña y búsqueda, y pagina por cliente', async () => {
      expect((await list('timing=OVERDUE')).plansTotal).toBe(1);
      expect((await list('timing=UPCOMING')).items[0]!.plans[0]!.id).toBe(
        bgh.id,
      );
      const later = await list('view=LATER');
      expect(later.items).toMatchObject([
        {
          plans: [{ equipment: { brand: 'Surrey' } }],
          offer: [{ id: bgh.id }],
        },
      ]);
      expect((await list('search=mitre')).total).toBe(1);
      expect((await list('search=perez+bgh')).total).toBe(1);
      expect((await list('search=55550111')).total).toBe(0);
      expect((await list('search=5555-0111')).total).toBe(2);
      const page2 = await list('page=2&pageSize=1');
      expect(page2).toMatchObject({ page: 2, total: 2 });
      expect(page2.items).toHaveLength(1);
      await api().get('/maintenance-plans?view=ALL').expect(422);
    });

    it('avisa si el equipo ya tiene una visita abierta', async () => {
      await api()
        .post('/work-orders', {
          customerSiteId: casa.siteId,
          equipmentId: casa.equipmentId,
          serviceType: 'REPAIR',
          description: 'Gotea',
          scheduledDate: day(1),
          assigneeId: diegoId,
        })
        .expect(201);
      const { group } = await site(casa.siteId);
      expect(group.plans[0]!.openWorkOrder).toMatchObject({
        number: 1,
        status: 'SCHEDULED',
        scheduledDate: day(1),
      });
    });

    it('la sede sin nada cerca muestra todos los abiertos', async () => {
      await api()
        .post('/maintenance-plans/dismiss', {
          plans: [ref(bgh)],
          reason: 'No le interesa',
        })
        .expect(200);
      const { group } = await site(casa.siteId);
      expect(group.plans).toMatchObject([{ equipment: { brand: 'Surrey' } }]);
      expect(group.offer).toEqual([]);
      expect((await list('view=DISMISSED')).items[0]!.plans[0]!.id).toBe(
        bgh.id,
      );
    });
  });

  describe('inicio', () => {
    it('cuenta las órdenes del día y los mantenimientos para contactar', async () => {
      await propose(casa.equipmentId, { dueOn: day(-3) });
      await propose(local.equipmentId, { dueOn: day(120) });
      const order = await readyToFinish(casa.equipmentId);
      await api()
        .post(`/work-orders/${order.id}/transitions`, {
          version: order.version,
          to: 'COMPLETED',
        })
        .expect(200);
      await api()
        .post('/work-orders', {
          customerSiteId: casa.siteId,
          serviceType: 'REPAIR',
          description: 'Sin técnico',
        })
        .expect(201);
      const body = (await api().get('/dashboard').expect(200))
        .body as DashboardResponse;
      expect(body).toMatchObject({
        today: day(),
        counts: {
          visitsToday: 1,
          unassigned: 1,
          inProgress: 0,
          completedThisWeek: 1,
          maintenanceToContact: 1,
          maintenanceOverdue: 1,
        },
        maintenanceGroups: [
          { customer: { displayName: 'Juan Pérez' }, offer: [] },
        ],
        nextMaintenance: { dueOn: day(-3) },
      });
      expect(body.weekStart <= body.today).toBe(true);

      const unassigned = await api()
        .get('/work-orders?unassigned=true')
        .expect(200);
      expect(unassigned.body.total).toBe(1);
    });
  });

  describe('permisos y aislamiento', () => {
    it('el técnico no accede a mantenimientos ni al inicio', async () => {
      const tech = api(technician);
      await tech.get('/maintenance-plans').expect(403);
      await tech.get(`/maintenance-plans/sites/${casa.siteId}`).expect(403);
      await tech.get(`/equipment/${casa.equipmentId}/maintenance`).expect(403);
      await tech.get('/dashboard').expect(403);
      await tech
        .post('/maintenance-plans', {
          equipmentId: casa.equipmentId,
          intervalMonths: 6,
        })
        .expect(403);
    });

    it('otra empresa no ve ni toca los planes', async () => {
      const bgh = await propose(casa.equipmentId, { dueOn: day(5) });
      const norte = api(bruno, 'frionorte');
      expect(
        (await norte.get('/maintenance-plans').expect(200)).body.total,
      ).toBe(0);
      await norte.get(`/maintenance-plans/sites/${casa.siteId}`).expect(404);
      await norte.get(`/equipment/${casa.equipmentId}/maintenance`).expect(404);
      await norte
        .patch(`/maintenance-plans/${bgh.id}`, { version: 1, dueOn: day(6) })
        .expect(404);
      await norte
        .post('/maintenance-plans/dismiss', {
          plans: [ref(bgh)],
          reason: 'x',
        })
        .expect(404);
      await norte
        .post('/maintenance-plans', {
          equipmentId: casa.equipmentId,
          intervalMonths: 6,
        })
        .expect(404);
      // Y tampoco mezclando un plan propio con uno ajeno.
      const own = await propose(foreign.equipmentId, { dueOn: day(5) }, norte);
      await norte
        .post('/maintenance-plans/contacts', {
          plans: [ref(own), ref(bgh)],
          channel: 'PHONE',
          outcome: 'NO_ANSWER',
        })
        .expect(404);
      expect((await equipment(casa.equipmentId)).current).toMatchObject({
        status: 'PENDING',
        version: 1,
      });
    });
  });
});
