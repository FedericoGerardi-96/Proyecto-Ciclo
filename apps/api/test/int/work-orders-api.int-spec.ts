import request from 'supertest';
import type { App } from 'supertest/types.js';
import { todayIn } from '../../src/common/local-date.js';
import type {
  WorkOrderPageResponse,
  WorkOrderResponse,
} from '../../src/modules/work-orders/dto/work-orders.dto.js';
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
 * API de órdenes para la oficina (Hito 3, incremento 2; HU-05, §5.4 y §15.2).
 * Escenario: ClimaSur (Ana propietaria, un coordinador y dos técnicos) y
 * Frío Norte (Bruno propietario), cada una con un cliente, sede y equipo.
 */
const NOWHERE = '019b0000-0000-7000-8000-000000000000';
const TIMEZONE = 'America/Argentina/Buenos_Aires';

/** Día de la empresa, corrido `days`. */
const day = (days = 0): string => {
  const date = new Date(`${todayIn(TIMEZONE)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

interface Place {
  customerId: string;
  siteId: string;
  equipmentId: string;
}

describe('Órdenes: API de la oficina (integración con PostgreSQL)', () => {
  let ctx: TestApp;
  let http: App;

  let ana: string;
  let bruno: string;
  let coordinator: string;
  let technician: string;
  /** Membresías de los técnicos de ClimaSur y del dueño de Frío Norte. */
  let diegoId: string;
  let luciaId: string;
  let brunoId: string;

  let local: Place; // Panadería La Espiga (ClimaSur)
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
    const send = (
      method: 'get' | 'post' | 'patch' | 'put',
      path: string,
      body?: object,
    ) =>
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
    site: Record<string, unknown> = {},
    client = api(),
  ): Promise<Place> => {
    const customer = await client
      .post('/customers', {
        type: 'BUSINESS',
        displayName,
        contactPhone: '+54 11 5555-0122',
        site: {
          streetAddress: 'Av. Mitre 845',
          locality: 'Avellaneda',
          accessNotes: 'Tocar timbre',
          ...site,
        },
      })
      .expect(201);
    const siteId = customer.body.sites[0].id as string;
    const equipment = await client
      .post('/equipment', {
        customerSiteId: siteId,
        type: 'SPLIT',
        brand: 'BGH',
        location: 'Salón',
        capacity: { value: 5.3, unit: 'KW' },
      })
      .expect(201);
    return {
      customerId: customer.body.id as string,
      siteId,
      equipmentId: equipment.body.id as string,
    };
  };

  const newOrder = (data: Record<string, unknown> = {}) => ({
    customerSiteId: local.siteId,
    serviceType: 'REPAIR',
    description: 'Gotea agua sobre el mostrador',
    ...data,
  });

  const createOrder = async (
    data: Record<string, unknown> = {},
    client = api(),
  ): Promise<WorkOrderResponse> =>
    (await client.post('/work-orders', newOrder(data)).expect(201)).body;

  const scheduled = (data: Record<string, unknown> = {}) =>
    createOrder({ scheduledDate: day(), assigneeId: diegoId, ...data });

  const move = (order: WorkOrderResponse, to: string, reason?: string) =>
    api().post(`/work-orders/${order.id}/transitions`, {
      version: order.version,
      to,
      reason,
    });

  const reschedule = (order: WorkOrderResponse, data: object) =>
    api().put(`/work-orders/${order.id}/schedule`, {
      version: order.version,
      ...data,
    });

  const inStatus = async (
    status: 'IN_PROGRESS' | 'ON_HOLD' | 'WAITING_APPROVAL' | 'CANCELLED',
  ): Promise<WorkOrderResponse> => {
    const order = await scheduled();
    if (status === 'CANCELLED') {
      return (await move(order, status, 'No hace falta').expect(200)).body;
    }
    const started = (await move(order, 'IN_PROGRESS').expect(200))
      .body as WorkOrderResponse;
    return status === 'IN_PROGRESS'
      ? started
      : (await move(started, status, 'Falta un repuesto').expect(200)).body;
  };

  const list = async (query: string): Promise<WorkOrderPageResponse> =>
    (await api().get(`/work-orders?${query}`).expect(200)).body;

  const numbers = async (query: string): Promise<number[]> =>
    (await list(query)).items.map((order) => order.number);

  beforeEach(async () => {
    await resetDatabase(ctx.admin);

    ana = await register('ClimaSur', 'climasur', 'ana@climasur.com');
    bruno = await register('Frío Norte', 'frionorte', 'bruno@frionorte.com');
    const member = (role: 'COORDINATOR' | 'TECHNICIAN') =>
      addMember(ctx, { tenantSlug: 'climasur', role });
    const membershipOf = async (email: string) =>
      (
        await ctx.admin.tenantMembership.findFirstOrThrow({
          where: { user: { email } },
        })
      ).id;

    coordinator = await login((await member('COORDINATOR')).email);
    const diego = await member('TECHNICIAN');
    technician = await login(diego.email);
    diegoId = await membershipOf(diego.email);
    luciaId = await membershipOf((await member('TECHNICIAN')).email);
    brunoId = await membershipOf('bruno@frionorte.com');

    local = await createPlace('Panadería La Espiga');
    foreign = await createPlace('Sofía Herrera', {}, api(bruno, 'frionorte'));
  });

  describe('alta', () => {
    it('con fecha y técnico nace agendada, con número, checklist e historial', async () => {
      const order = await scheduled({
        equipmentId: local.equipmentId,
        priority: 'HIGH',
        windowStart: '09:00',
        windowEnd: '11:00',
      });
      expect(order).toMatchObject({
        number: 1,
        status: 'SCHEDULED',
        version: 1,
        priority: 'HIGH',
        scheduledDate: day(),
        windowStart: '09:00',
        windowEnd: '11:00',
        overdue: false,
        assignee: { id: diegoId },
        site: {
          streetAddress: 'Av. Mitre 845',
          accessNotes: 'Tocar timbre',
          customer: {
            displayName: 'Panadería La Espiga',
            contactPhone: '+54 11 5555-0122',
          },
        },
        equipment: {
          id: local.equipmentId,
          brand: 'BGH',
          capacity: { value: 5.3, unit: 'KW' },
        },
        events: [{ kind: 'CREATED', fromStatus: null, toStatus: 'SCHEDULED' }],
      });
      expect(order.checklist).toHaveLength(6);
      expect(order.checklist[0]).toMatchObject({
        position: 1,
        done: false,
        doneBy: null,
      });
      expect(order.allowedTransitions).toEqual(
        expect.arrayContaining([
          { to: 'IN_PROGRESS', requiresReason: false },
          { to: 'CANCELLED', requiresReason: true },
        ]),
      );
    });

    it('sin fecha, técnico ni equipo queda sin agendar y por identificar', async () => {
      expect(await createOrder()).toMatchObject({
        status: 'DRAFT',
        priority: 'NORMAL',
        equipment: null,
        assignee: null,
        scheduledDate: null,
      });
      // Con uno solo de los dos datos, también.
      const onlyDate = await createOrder({ scheduledDate: day(1) });
      expect(onlyDate.status).toBe('DRAFT');
      const onlyPerson = await createOrder({ assigneeId: diegoId });
      expect(onlyPerson.status).toBe('DRAFT');
    });

    it('numera por empresa, sin repetir con altas simultáneas', async () => {
      const orders = await Promise.all(
        Array.from({ length: 5 }, () => createOrder()),
      );
      expect(orders.map((o) => o.number).sort((a, b) => a - b)).toEqual([
        1, 2, 3, 4, 5,
      ]);
      const other = await createOrder(
        { customerSiteId: foreign.siteId },
        api(bruno, 'frionorte'),
      );
      expect(other.number).toBe(1);
    });

    const DATE = { scheduledDate: '2026-12-17' };
    it.each([
      ['descripción vacía', { description: '  ' }, 'description'],
      ['fecha inexistente', { scheduledDate: '2026-02-30' }, 'scheduledDate'],
      [
        'fecha con hora',
        { scheduledDate: '2026-12-17T10:00' },
        'scheduledDate',
      ],
      ['horario sin fecha', { windowStart: '09:00' }, 'scheduledDate'],
      ['fin sin inicio', { ...DATE, windowEnd: '11:00' }, 'windowStart'],
      [
        'fin anterior al inicio',
        { ...DATE, windowStart: '11:00', windowEnd: '09:00' },
        'windowEnd',
      ],
      ['hora inválida', { ...DATE, windowStart: '25:00' }, 'windowStart'],
      ['tipo de servicio', { serviceType: 'CLEANING' }, 'serviceType'],
      ['estado de contrabando', { status: 'COMPLETED' }, 'status'],
    ])('rechaza: %s', async (_, data, field) => {
      const res = await api().post('/work-orders', newOrder(data)).expect(422);
      expect(res.body.error.details.fields).toHaveProperty(field);
    });

    it('rechaza un equipo de otra sede y una persona que no está activa', async () => {
      const other = await createPlace('Juan Pérez');
      const wrongSite = await api()
        .post('/work-orders', newOrder({ equipmentId: other.equipmentId }))
        .expect(422);
      expect(wrongSite.body.error.details.fields).toHaveProperty('equipmentId');

      await ctx.admin.tenantMembership.update({
        where: { id: luciaId },
        data: { status: 'DISABLED' },
      });
      const inactive = await api()
        .post('/work-orders', newOrder({ assigneeId: luciaId }))
        .expect(422);
      expect(inactive.body.error.details.fields).toHaveProperty('assigneeId');
    });
  });

  describe('listado', () => {
    it('combina filtros por estado, técnico, día, cliente, sede y equipo', async () => {
      const home = await createPlace('Juan Pérez', { locality: 'CABA' });
      await scheduled({ equipmentId: local.equipmentId }); // 1
      await scheduled({ assigneeId: luciaId, scheduledDate: day(1) }); // 2
      await createOrder({ customerSiteId: home.siteId }); // 3, sin agendar
      await inStatus('ON_HOLD'); // 4

      const { siteId, equipmentId } = local;
      const cases: [string, number[]][] = [
        ['', [4, 3, 2, 1]],
        ['status=DRAFT,ON_HOLD', [4, 3]],
        ['status=DRAFT&status=ON_HOLD', [4, 3]],
        [`assigneeId=${luciaId}`, [2]],
        [`dateFrom=${day()}&dateTo=${day()}`, [4, 1]],
        [`dateFrom=${day(1)}`, [2]],
        [`customerId=${home.customerId}`, [3]],
        [`siteId=${siteId}&status=SCHEDULED`, [2, 1]],
        [`equipmentId=${equipmentId}`, [1]],
      ];
      for (const [query, expected] of cases) {
        expect(await numbers(query), query).toEqual(expected);
      }

      const page = await list('page=2&pageSize=3');
      expect(page).toMatchObject({ page: 2, pageSize: 3, total: 4 });
      expect(page.items).toHaveLength(1);
    });

    it('busca por número, cliente o dirección', async () => {
      const home = await createPlace('Juan Benítez', {
        streetAddress: 'Av. Cabildo 2',
        locality: 'CABA',
      });
      await createOrder(); // 1, La Espiga
      await createOrder(); // 2, La Espiga
      await createOrder({ customerSiteId: home.siteId }); // 3, Cabildo 2

      const cases: [string, number[]][] = [
        ['#0002', [2]],
        ['2', [3, 2, 1]], // sin #, también coincide con direcciones y teléfonos
        ['benitez cabildo', [3]],
        ['ESPIGA avellaneda', [2, 1]],
        ['espiga cabildo', []],
      ];
      for (const [text, expected] of cases) {
        const found = await numbers(`search=${encodeURIComponent(text)}`);
        expect(found, text).toEqual(expected);
      }
    });

    it('marca como atrasadas solo las agendadas para un día que ya pasó', async () => {
      await scheduled({ scheduledDate: day(-1) }); // 1, atrasada
      await scheduled(); // 2, hoy
      const started = await scheduled({ scheduledDate: day(-1) }); // 3, empezada
      await move(started, 'IN_PROGRESS').expect(200);
      await createOrder({ scheduledDate: day(-1) }); // 4, sin técnico

      expect(await numbers('overdue=true')).toEqual([1]);
      expect(await numbers('overdue=false')).toEqual([4, 3, 2]);
      const { items } = await list('');
      expect(items.filter((o) => o.overdue).map((o) => o.number)).toEqual([1]);
    });

    it('ordena la agenda por día y horario, con las «sin horario» primero', async () => {
      await scheduled({ windowStart: '14:00' }); // 1
      await scheduled({ windowStart: '08:30' }); // 2
      await scheduled(); // 3, sin horario
      await scheduled({ scheduledDate: day(-1), windowStart: '16:00' }); // 4
      await createOrder(); // 5, sin fecha
      expect(await numbers('sort=schedule')).toEqual([4, 3, 2, 1, 5]);
    });

    it('trae el motivo del estado actual', async () => {
      await inStatus('ON_HOLD');
      const { items } = await list('');
      expect(items[0]?.statusReason).toBe('Falta un repuesto');
    });

    it.each([
      'status=NOPE',
      'dateFrom=17/12/2026',
      'overdue=quizas',
      'sort=price',
      'assigneeId=1',
      'dateFrom=2026-12-18&dateTo=2026-12-17',
    ])('rechaza filtros inválidos: %s', async (query) => {
      await api().get(`/work-orders?${query}`).expect(422);
    });
  });

  describe('edición', () => {
    const edit = (order: WorkOrderResponse, data: object) =>
      api().patch(`/work-orders/${order.id}`, {
        version: order.version,
        ...data,
      });

    it('cambia prioridad, descripción y equipo, y registra el equipo en el historial', async () => {
      const { body } = await edit(await createOrder(), {
        priority: 'URGENT',
        description: 'Gotea mucho',
        equipmentId: local.equipmentId,
      }).expect(200);
      expect(body).toMatchObject({
        version: 2,
        priority: 'URGENT',
        description: 'Gotea mucho',
        equipment: { id: local.equipmentId },
      });
      expect(body.events.at(-1)).toMatchObject({
        kind: 'EQUIPMENT_CHANGED',
        changes: { from: null, to: { id: local.equipmentId, brand: 'BGH' } },
      });
    });

    it('al cambiar de sede, el equipo anterior queda por identificar', async () => {
      const other = await createPlace('Juan Pérez');
      const order = await createOrder({ equipmentId: local.equipmentId });
      const { body } = await edit(order, {
        customerSiteId: other.siteId,
      }).expect(200);
      expect(body.site.id).toBe(other.siteId);
      expect(body.equipment).toBeNull();

      const wrong = await edit(body, {
        equipmentId: local.equipmentId,
      }).expect(422);
      expect(wrong.body.error.details.fields).toHaveProperty('equipmentId');
    });

    it('cambiar el tipo de servicio renueva el checklist, pero no si ya empezó', async () => {
      const { body } = await edit(await scheduled(), {
        serviceType: 'INSPECTION',
      }).expect(200);
      expect(body.checklist).toHaveLength(3);

      const started = await inStatus('IN_PROGRESS');
      const res = await edit(started, { serviceType: 'INSPECTION' }).expect(
        409,
      );
      expect(res.body.error.code).toBe('WORK_ORDER_STARTED');
      // El resto sí se puede corregir.
      await edit(started, { priority: 'HIGH' }).expect(200);
    });

    it('una orden cerrada no se edita ni se agenda', async () => {
      const order = await inStatus('CANCELLED');
      expect(order.allowedTransitions).toEqual([]);
      const attempts = [
        edit(order, { priority: 'LOW' }),
        reschedule(order, { scheduledDate: day(), assigneeId: diegoId }),
      ];
      for (const attempt of attempts) {
        const res = await attempt.expect(409);
        expect(res.body.error.code).toBe('WORK_ORDER_CLOSED');
      }
    });
  });

  describe('agenda', () => {
    it('agenda un borrador y registra estado, técnico y fecha', async () => {
      const visit = {
        scheduledDate: day(1),
        windowStart: '08:30',
        windowEnd: '12:00',
      };
      const res = await reschedule(await createOrder(), {
        ...visit,
        assigneeId: diegoId,
      }).expect(200);
      const body = res.body as WorkOrderResponse;
      expect(body).toMatchObject({ status: 'SCHEDULED', version: 2 });
      expect(body.events.map((event) => event.kind)).toEqual([
        'CREATED',
        'STATUS_CHANGED',
        'ASSIGNMENT_CHANGED',
        'SCHEDULE_CHANGED',
      ]);
      expect(body.events.at(-1)?.changes).toEqual({ from: null, to: visit });
    });

    it('reasigna sin tocar la fecha: un solo evento, con las dos personas', async () => {
      const order = await scheduled({ windowStart: '09:00' });
      const { body } = await reschedule(order, {
        scheduledDate: day(),
        windowStart: '09:00',
        assigneeId: luciaId,
      }).expect(200);
      expect(body.events).toHaveLength(2);
      expect(body.events[1]).toMatchObject({
        kind: 'ASSIGNMENT_CHANGED',
        changes: { from: { id: diegoId }, to: { id: luciaId } },
      });
    });

    it('un borrador admite datos a medias; una orden agendada no', async () => {
      const half = { scheduledDate: day(2) };
      const draft = await reschedule(await createOrder(), half).expect(200);
      expect(draft.body).toMatchObject({ status: 'DRAFT', ...half });

      const res = await reschedule(await scheduled(), half).expect(422);
      expect(res.body.error.code).toBe('SCHEDULE_REQUIRED');
    });

    it.each(['ON_HOLD', 'WAITING_APPROVAL'] as const)(
      'reagenda desde %s y conserva el inicio original',
      async (status) => {
        const order = await inStatus(status);
        const { body } = await reschedule(order, {
          scheduledDate: day(3),
          assigneeId: luciaId,
        }).expect(200);
        expect(body).toMatchObject({
          status: 'SCHEDULED',
          statusReason: null,
          startedAt: order.startedAt,
          assignee: { id: luciaId },
        });
      },
    );

    it('en curso no se reasigna: primero hay que pausarla', async () => {
      const res = await reschedule(await inStatus('IN_PROGRESS'), {
        scheduledDate: day(),
        assigneeId: luciaId,
      }).expect(409);
      expect(res.body.error.code).toBe('INVALID_TRANSITION');
    });

    it('se puede reprogramar aunque la persona asignada ya no esté activa', async () => {
      const order = await scheduled();
      await ctx.admin.tenantMembership.update({
        where: { id: diegoId },
        data: { status: 'DISABLED' },
      });
      await reschedule(order, {
        scheduledDate: day(1),
        assigneeId: diegoId,
      }).expect(200);
    });

    it('quitar de la agenda libera el día y al técnico, y lo registra', async () => {
      const order = await scheduled({ windowStart: '09:00' });
      const res = await move(order, 'DRAFT').expect(200);
      const body = res.body as WorkOrderResponse;
      expect(body).toMatchObject({
        status: 'DRAFT',
        scheduledDate: null,
        windowStart: null,
        assignee: null,
      });
      expect(body.events.slice(1)).toMatchObject([
        { kind: 'STATUS_CHANGED', toStatus: 'DRAFT' },
        {
          kind: 'ASSIGNMENT_CHANGED',
          changes: { from: { id: diegoId }, to: null },
        },
        {
          kind: 'SCHEDULE_CHANGED',
          changes: { from: { scheduledDate: day() }, to: null },
        },
      ]);
    });
  });

  describe('transiciones', () => {
    it('pausar, pedir aprobación y cancelar exigen motivo', async () => {
      const order = await inStatus('IN_PROGRESS');
      for (const to of ['ON_HOLD', 'WAITING_APPROVAL', 'CANCELLED']) {
        const res = await move(order, to, '   ').expect(422);
        expect(res.body.error.details.fields).toHaveProperty('reason');
      }
      const reason = 'Falta capacitor';
      const { body } = await move(order, 'ON_HOLD', reason).expect(200);
      expect(body.statusReason).toBe(reason);
      expect(body.events.at(-1)).toMatchObject({
        kind: 'STATUS_CHANGED',
        fromStatus: 'IN_PROGRESS',
        toStatus: 'ON_HOLD',
        reason,
      });
    });

    it('rechaza un paso que no existe, y agendar va por /schedule', async () => {
      const res = await move(await createOrder(), 'COMPLETED').expect(409);
      expect(res.body.error.code).toBe('INVALID_TRANSITION');
      await move(await inStatus('ON_HOLD'), 'SCHEDULED').expect(422);
    });

    it('finaliza solo con el checklist obligatorio y el resultado', async () => {
      const order = await inStatus('IN_PROGRESS');
      const noChecklist = await move(order, 'COMPLETED').expect(422);
      expect(noChecklist.body.error.code).toBe('CHECKLIST_INCOMPLETE');

      // La oficina también carga los pasos y el resultado.
      for (const item of order.checklist.filter((i) => i.required)) {
        await api()
          .put(`/work-orders/${order.id}/checklist/${item.id}`, { done: true })
          .expect(200);
      }
      const noResult = await move(order, 'COMPLETED').expect(422);
      expect(noResult.body.error.code).toBe('RESULT_REQUIRED');

      const report = await api()
        .put(`/work-orders/${order.id}/report`, {
          resultSummary: 'Se cambió el capacitor',
          materials: [{ quantity: '1', description: 'Capacitor de marcha' }],
        })
        .expect(200);
      expect(report.body).toEqual({
        resultSummary: 'Se cambió el capacitor',
        materials: [{ quantity: '1', description: 'Capacitor de marcha' }],
      });
      const { body } = await move(order, 'COMPLETED').expect(200);
      expect(body).toMatchObject({
        status: 'COMPLETED',
        version: order.version + 1,
        materials: [{ quantity: '1', description: 'Capacitor de marcha' }],
      });
      expect(body.completedAt).not.toBeNull();
      expect(body.allowedTransitions).toEqual([]);
      expect(body.checklist[0].doneBy).not.toBeNull();
    });
  });

  describe('concurrencia (§15.2.8)', () => {
    it('con una versión vieja responde 409 y no cambia nada', async () => {
      const order = await scheduled();
      await move(order, 'IN_PROGRESS').expect(200);

      const attempts = [
        move(order, 'CANCELLED', 'No va más'),
        api().patch(`/work-orders/${order.id}`, {
          version: order.version,
          priority: 'LOW',
        }),
        reschedule(order, { scheduledDate: day(1), assigneeId: luciaId }),
      ];
      for (const attempt of attempts) {
        const res = await attempt.expect(409);
        expect(res.body.error.code).toBe('WORK_ORDER_CHANGED');
      }
      const current = await api().get(`/work-orders/${order.id}`).expect(200);
      expect(current.body).toMatchObject({
        status: 'IN_PROGRESS',
        priority: 'NORMAL',
        version: 2,
      });
    });

    it('de varios cambios simultáneos entra uno solo', async () => {
      const order = await inStatus('IN_PROGRESS');
      const results = await Promise.all([
        move(order, 'ON_HOLD', 'Falta un repuesto'),
        move(order, 'CANCELLED', 'El cliente canceló'),
        move(order, 'WAITING_APPROVAL', 'Trabajo adicional'),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200, 409, 409,
      ]);
      const { body } = await api().get(`/work-orders/${order.id}`).expect(200);
      expect(body.version).toBe(order.version + 1);
      expect(body.events).toHaveLength(order.events.length + 1);
    });
  });

  describe('historial del equipo', () => {
    it('muestra sus órdenes, de la más nueva a la más vieja', async () => {
      const { equipmentId } = local;
      await scheduled({ equipmentId, scheduledDate: day(1) }); // 1
      await scheduled({ equipmentId, scheduledDate: day(-10) }); // 2
      await scheduled(); // 3, otro trabajo, sin equipo

      const { body } = await api()
        .get(`/equipment/${equipmentId}/history`)
        .expect(200);
      expect(body.total).toBe(2);
      expect(body.items).toMatchObject([
        { number: 1, serviceType: 'REPAIR', assignee: { id: diegoId } },
        { number: 2, resultSummary: null },
      ]);
    });

    it('vacío no es un error; un equipo inexistente, sí', async () => {
      const empty = await api()
        .get(`/equipment/${local.equipmentId}/history`)
        .expect(200);
      expect(empty.body).toMatchObject({ items: [], total: 0 });
      await api().get(`/equipment/${NOWHERE}/history`).expect(404);
    });
  });

  describe('permisos y aislamiento (HU-05, §15.2)', () => {
    it('el propietario accede igual que el coordinador', async () => {
      const order = await createOrder({}, api(ana));
      await api(ana).get(`/work-orders/${order.id}`).expect(200);
    });

    it('el técnico no entra a las rutas de la oficina, ni con su propia orden', async () => {
      const order = await scheduled({ equipmentId: local.equipmentId });
      const path = `/work-orders/${order.id}`;
      const tech = api(technician);
      const attempts = [
        tech.get('/work-orders'),
        tech.get(path),
        tech.post('/work-orders', newOrder()),
        tech.patch(path, { version: 1 }),
        tech.put(`${path}/schedule`, { version: 1 }),
        tech.put(`${path}/checklist/${order.checklist[0]!.id}`, { done: true }),
        tech.put(`${path}/report`, { resultSummary: 'x' }),
        tech.post(`${path}/transitions`, { version: 1, to: 'IN_PROGRESS' }),
        tech.get(`/equipment/${local.equipmentId}/history`),
      ];
      for (const attempt of attempts) {
        const res = await attempt.expect(403);
        expect(res.body.error.code).toBe('FORBIDDEN_ROLE');
      }
    });

    it('sin sesión no hay acceso', async () => {
      await request(http)
        .get('/api/v1/work-orders')
        .set('X-Tenant', 'climasur')
        .expect(401);
    });

    it('otra empresa no ve ni cambia la orden: responde igual que si no existiera', async () => {
      const order = await scheduled({ equipmentId: local.equipmentId });
      const other = api(bruno, 'frionorte');
      for (const id of [order.id, NOWHERE]) {
        const path = `/work-orders/${id}`;
        const attempts = [
          other.get(path),
          other.patch(path, { version: 1, priority: 'LOW' }),
          other.put(`${path}/schedule`, {
            version: 1,
            scheduledDate: day(),
            assigneeId: brunoId,
          }),
          other.post(`${path}/transitions`, {
            version: 1,
            to: 'CANCELLED',
            reason: 'x',
          }),
        ];
        for (const attempt of attempts) {
          const res = await attempt.expect(404);
          expect(res.body.error.code).toBe('WORK_ORDER_NOT_FOUND');
        }
      }
      await other.get(`/equipment/${local.equipmentId}/history`).expect(404);
      for (const query of ['', `equipmentId=${local.equipmentId}`]) {
        const res = await other.get(`/work-orders?${query}`).expect(200);
        expect(res.body.total).toBe(0);
      }
    });

    it('no se puede vincular una sede, un equipo o una persona de otra empresa', async () => {
      const order = await createOrder();
      const path = `/work-orders/${order.id}`;
      const attempts = [
        {
          field: 'customerSiteId',
          send: api().post(
            '/work-orders',
            newOrder({ customerSiteId: foreign.siteId }),
          ),
        },
        {
          field: 'customerSiteId',
          send: api().patch(path, {
            version: 1,
            customerSiteId: foreign.siteId,
          }),
        },
        {
          field: 'equipmentId',
          send: api().patch(path, {
            version: 1,
            equipmentId: foreign.equipmentId,
          }),
        },
        {
          field: 'assigneeId',
          send: reschedule(order, {
            scheduledDate: day(),
            assigneeId: brunoId,
          }),
        },
      ];
      for (const { field, send } of attempts) {
        const res = await send.expect(422);
        expect(res.body.error.details.fields).toHaveProperty(field);
      }
      const after = await api().get(path).expect(200);
      expect(after.body).toMatchObject({ version: 1, assignee: null });
    });
  });
});
