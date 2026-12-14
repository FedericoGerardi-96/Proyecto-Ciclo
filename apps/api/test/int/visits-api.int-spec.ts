import request from 'supertest';
import type { App } from 'supertest/types.js';
import { todayIn } from '../../src/common/local-date.js';
import type {
  VisitListResponse,
  VisitResponse,
} from '../../src/modules/work-orders/dto/visits.dto.js';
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
 * «Mis visitas»: la API de quien hace el trabajo (Hito 3, incremento 3; HU-03,
 * HU-05, §5.4 y §15.3). Escenario: ClimaSur (Ana propietaria, un coordinador y
 * dos técnicos, Diego y Lucía) y Frío Norte (Bruno propietario).
 */
const NOWHERE = '019b0000-0000-7000-8000-000000000000';
const TIMEZONE = 'America/Argentina/Buenos_Aires';

const day = (days = 0): string => {
  const date = new Date(`${todayIn(TIMEZONE)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

interface Place {
  siteId: string;
  equipmentId: string;
}

describe('Mis visitas: API de quien hace el trabajo (integración con PostgreSQL)', () => {
  let ctx: TestApp;
  let http: App;

  let ana: string;
  let bruno: string;
  let coordinator: string;
  let diego: string;
  let lucia: string;
  let anaId: string;
  let diegoId: string;
  let luciaId: string;

  let local: Place; // Panadería La Espiga (ClimaSur)
  let secondEquipmentId: string; // otro equipo de la misma sede
  let otherSite: Place; // otra sede de ClimaSur
  let foreign: Place; // Frío Norte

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

  const api = (token: string, tenant = 'climasur') => {
    const send = (
      method: 'get' | 'post' | 'put',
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
      put: (path: string, body: object) => send('put', path, body),
    };
  };

  const office = () => api(coordinator);

  const createPlace = async (
    displayName: string,
    client = office(),
  ): Promise<Place> => {
    const customer = await client
      .post('/customers', {
        type: 'BUSINESS',
        displayName,
        contactName: 'María Gómez',
        contactPhone: '+54 11 5555-0122',
        contactEmail: 'maria@laespiga.com',
        notes: 'Paga a 30 días',
        site: {
          streetAddress: 'Av. Mitre 845',
          locality: 'Avellaneda',
          accessNotes: 'Abren a las 6',
        },
      })
      .expect(201);
    const siteId = customer.body.sites[0].id as string;
    const equipment = await client
      .post('/equipment', {
        customerSiteId: siteId,
        type: 'FLOOR_CEILING',
        brand: 'Carrier',
        location: 'Salón de ventas',
        serialNumber: 'DEMO-CAR-0003',
      })
      .expect(201);
    return { siteId, equipmentId: equipment.body.id as string };
  };

  /** Orden agendada para hoy a Diego, salvo que se indique otra cosa. */
  const createVisit = async (
    data: Record<string, unknown> = {},
  ): Promise<WorkOrderResponse> =>
    (
      await office()
        .post('/work-orders', {
          customerSiteId: local.siteId,
          equipmentId: local.equipmentId,
          serviceType: 'REPAIR',
          description: 'Gotea agua sobre el mostrador',
          scheduledDate: day(),
          assigneeId: diegoId,
          ...data,
        })
        .expect(201)
    ).body;

  const officeMove = (
    order: { id: string; version: number },
    to: string,
    reason?: string,
  ) =>
    office().post(`/work-orders/${order.id}/transitions`, {
      version: order.version,
      to,
      reason,
    });

  const move = (
    order: { id: string; version: number },
    to: string,
    reason?: string,
    token = diego,
  ) =>
    api(token).post(`/my-visits/${order.id}/transitions`, {
      version: order.version,
      to,
      reason,
    });

  const visit = async (id: string, token = diego): Promise<VisitResponse> =>
    (await api(token).get(`/my-visits/${id}`).expect(200)).body;

  const started = async (
    data: Record<string, unknown> = {},
  ): Promise<VisitResponse> =>
    (await move(await createVisit(data), 'IN_PROGRESS').expect(200)).body;

  /** Marca todos los pasos obligatorios, como lo haría el técnico. */
  const completeChecklist = async (order: VisitResponse, token = diego) => {
    for (const item of order.checklist.filter((i) => i.required)) {
      await api(token)
        .put(`/my-visits/${order.id}/checklist/${item.id}`, { done: true })
        .expect(200);
    }
  };

  const finish = async (
    order: VisitResponse,
    token = diego,
  ): Promise<VisitResponse> => {
    await completeChecklist(order, token);
    await api(token)
      .put(`/my-visits/${order.id}/report`, { resultSummary: 'Listo' })
      .expect(200);
    return (await move(order, 'COMPLETED', undefined, token).expect(200)).body;
  };

  const numbers = (list: { items: { number: number }[] }) =>
    list.items.map((item) => item.number);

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
    const diegoEmail = (await member('TECHNICIAN')).email;
    const luciaEmail = (await member('TECHNICIAN')).email;
    diego = await login(diegoEmail);
    lucia = await login(luciaEmail);
    diegoId = await membershipOf(diegoEmail);
    luciaId = await membershipOf(luciaEmail);
    anaId = await membershipOf('ana@climasur.com');

    local = await createPlace('Panadería La Espiga');
    secondEquipmentId = (
      await office()
        .post('/equipment', {
          customerSiteId: local.siteId,
          type: 'REFRIGERATION',
          location: 'Cámara de frío',
        })
        .expect(201)
    ).body.id;
    otherSite = await createPlace('Consorcio Rivadavia');
    foreign = await createPlace('Sofía Herrera', api(bruno, 'frionorte'));
  });

  describe('lista', () => {
    it('trae solo mis visitas abiertas, por día y horario', async () => {
      await createVisit({ windowStart: '14:00' }); // 1
      await createVisit({ windowStart: '09:00' }); // 2
      await createVisit({ scheduledDate: day(1) }); // 3
      await createVisit({ assigneeId: luciaId }); // 4, de Lucía
      await createVisit({ scheduledDate: null }); // 5, borrador a mi nombre
      await createVisit({ scheduledDate: day(-2) }); // 6, atrasada
      const cancelled = await createVisit(); // 7
      await officeMove(cancelled, 'CANCELLED', 'El cliente canceló').expect(
        200,
      );
      await createVisit(); // 8, sin horario: primera del día

      const list: VisitListResponse = (
        await api(diego).get('/my-visits').expect(200)
      ).body;
      expect(list.today).toBe(day());
      expect(numbers(list)).toEqual([6, 8, 2, 1, 3]);
      expect(list.items[0]).toMatchObject({
        overdue: true,
        status: 'SCHEDULED',
      });
      expect(list.items[1]).toMatchObject({
        overdue: false,
        checklistProgress: { done: 0, total: 6, requiredPending: 5 },
        site: {
          streetAddress: 'Av. Mitre 845',
          accessNotes: 'Abren a las 6',
          customer: {
            displayName: 'Panadería La Espiga',
            contactPhone: '+54 11 5555-0122',
          },
        },
        equipment: { id: local.equipmentId, brand: 'Carrier' },
      });

      const history = await api(diego).get('/my-visits/history').expect(200);
      expect(numbers(history.body)).toEqual([7]);
      expect(history.body.items[0]).toMatchObject({
        status: 'CANCELLED',
        statusReason: 'El cliente canceló',
      });
    });

    it('el propietario también ve las visitas que tiene asignadas', async () => {
      const order = await createVisit({ assigneeId: anaId });
      const list = await api(ana).get('/my-visits').expect(200);
      expect(numbers(list.body)).toEqual([order.number]);
    });
  });

  describe('ficha', () => {
    it('trae lo necesario para llegar y trabajar, y nada más', async () => {
      const order = await createVisit({
        windowStart: '09:00',
        windowEnd: '11:00',
      });
      const body = await visit(order.id);
      expect(body).toMatchObject({
        number: order.number,
        status: 'SCHEDULED',
        version: 1,
        windowStart: '09:00',
        statusReason: null,
        site: {
          locality: 'Avellaneda',
          accessNotes: 'Abren a las 6',
          customer: { contactName: 'María Gómez' },
        },
        equipment: { serialNumber: 'DEMO-CAR-0003' },
        equipmentHistory: [],
        resultSummary: null,
        materials: [],
        allowedTransitions: [{ to: 'IN_PROGRESS', requiresReason: false }],
      });
      expect(body.statusChangedAt).not.toBeNull();
      expect(body.checklist).toHaveLength(6);

      // Ni el email ni las notas del cliente, ni ids para navegar sus datos,
      // ni el historial interno de la orden.
      const text = JSON.stringify(body);
      for (const hidden of [
        'maria@laespiga.com',
        'Paga a 30 días',
        local.siteId,
      ]) {
        expect(text).not.toContain(hidden);
      }
      for (const key of ['events', 'createdBy', 'assignee']) {
        expect(body).not.toHaveProperty(key);
      }
    });
  });

  describe('trabajo', () => {
    it('flujo completo: queda finalizada y en el historial del equipo', async () => {
      const order = await started();
      expect(order).toMatchObject({ status: 'IN_PROGRESS', version: 2 });
      expect(order.startedAt).not.toBeNull();

      const tooSoon = await move(order, 'COMPLETED').expect(422);
      expect(tooSoon.body.error.code).toBe('CHECKLIST_INCOMPLETE');

      await completeChecklist(order);
      const item = order.checklist[0]!;
      const mark = await api(diego)
        .put(`/my-visits/${order.id}/checklist/${item.id}`, {
          note: 'Filtro muy sucio',
        })
        .expect(200);
      expect(mark.body).toMatchObject({
        id: item.id,
        done: true,
        note: 'Filtro muy sucio',
        doneBy: { id: diegoId },
      });

      const report = await api(diego)
        .put(`/my-visits/${order.id}/report`, {
          resultSummary: '  El desagüe estaba tapado. Lo destapé.  ',
          materials: [
            { quantity: '1', description: 'Limpiador de serpentinas' },
            { quantity: '2 m', description: 'Manguera de desagüe' },
          ],
        })
        .expect(200);
      expect(report.body.resultSummary).toBe(
        'El desagüe estaba tapado. Lo destapé.',
      );

      // Guardar pasos y resultado no cambia la versión: la decisión siguiente no falla.
      const done = (await move(order, 'COMPLETED').expect(200))
        .body as VisitResponse;
      expect(done).toMatchObject({
        status: 'COMPLETED',
        version: 3,
        checklistProgress: { requiredPending: 0 },
        materials: [
          { quantity: '1', description: 'Limpiador de serpentinas' },
          { quantity: '2 m', description: 'Manguera de desagüe' },
        ],
        allowedTransitions: [],
      });

      const list = await api(diego).get('/my-visits').expect(200);
      expect(list.body.items).toEqual([]);
      const history = await api(diego).get('/my-visits/history').expect(200);
      expect(numbers(history.body)).toEqual([order.number]);

      // La oficina ve la intervención en el equipo, y la próxima visita también.
      const equipment = await office()
        .get(`/equipment/${local.equipmentId}/history`)
        .expect(200);
      expect(equipment.body.items[0]).toMatchObject({
        status: 'COMPLETED',
        resultSummary: 'El desagüe estaba tapado. Lo destapé.',
      });
      const next = await visit(
        (await createVisit({ scheduledDate: day(7) })).id,
      );
      expect(next.equipmentHistory).toMatchObject([
        {
          number: order.number,
          serviceType: 'REPAIR',
          assignee: { id: diegoId },
          resultSummary: 'El desagüe estaba tapado. Lo destapé.',
        },
      ]);
    });

    it('un paso se puede reintentar sin cambiar quién ni cuándo lo marcó', async () => {
      const order = await started();
      const path = `/my-visits/${order.id}/checklist/${order.checklist[0]!.id}`;
      const first = await api(diego).put(path, { done: true }).expect(200);
      const retry = await api(diego).put(path, { done: true }).expect(200);
      expect(retry.body.doneAt).toBe(first.body.doneAt);

      const undone = await api(diego).put(path, { done: false }).expect(200);
      expect(undone.body).toMatchObject({
        done: false,
        doneBy: null,
        doneAt: null,
      });
    });

    it('pasos y resultado, solo con la visita empezada y abierta', async () => {
      const order = await visit((await createVisit()).id);
      const attempt = (o: VisitResponse) => [
        api(diego).put(`/my-visits/${o.id}/checklist/${o.checklist[0]!.id}`, {
          done: true,
        }),
        api(diego).put(`/my-visits/${o.id}/report`, { resultSummary: 'x' }),
      ];
      for (const req of attempt(order)) {
        const res = await req.expect(409);
        expect(res.body.error.code).toBe('WORK_NOT_STARTED');
      }

      // En pausa se puede seguir anotando; finalizada, no.
      const paused = (
        await move(await started(), 'ON_HOLD', 'Falta un repuesto').expect(200)
      ).body as VisitResponse;
      await attempt(paused)[1]!.expect(200);

      const closed = await finish(await started());
      for (const req of attempt(closed)) {
        const res = await req.expect(409);
        expect(res.body.error.code).toBe('WORK_ORDER_CLOSED');
      }
    });

    it('valida el resultado y los materiales', async () => {
      const order = await started();
      const path = `/my-visits/${order.id}/report`;
      const bad = [
        { resultSummary: 'x'.repeat(4001) },
        { materials: [{ quantity: '2 · 3', description: 'Filtro' }] },
        { materials: [{ quantity: '1', description: '' }] },
        { materials: 'Filtro' },
        {
          materials: Array.from({ length: 30 }, () => ({
            quantity: '1',
            description: 'x'.repeat(100),
          })),
        },
      ];
      for (const body of bad) {
        const res = await api(diego).put(path, body).expect(422);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      }
      // Vaciar es válido.
      const empty = await api(diego)
        .put(path, { resultSummary: '', materials: [] })
        .expect(200);
      expect(empty.body).toEqual({ resultSummary: null, materials: [] });
    });

    it('pausar y pedir aprobación exigen motivo; cancelar y reagendar son de la oficina', async () => {
      const order = await started();
      const noReason = await move(order, 'ON_HOLD').expect(422);
      expect(noReason.body.error.code).toBe('VALIDATION_ERROR');

      const paused = (
        await move(order, 'ON_HOLD', 'Falta un repuesto').expect(200)
      ).body as VisitResponse;
      expect(paused).toMatchObject({
        statusReason: 'Falta un repuesto',
        allowedTransitions: [{ to: 'IN_PROGRESS', requiresReason: false }],
      });
      const resumed = (await move(paused, 'IN_PROGRESS').expect(200))
        .body as VisitResponse;
      expect(resumed.startedAt).toBe(order.startedAt);

      const waiting = (
        await move(resumed, 'WAITING_APPROVAL', 'Cambiar la plaqueta').expect(
          200,
        )
      ).body as VisitResponse;
      expect(waiting.allowedTransitions).toEqual([]);
      for (const [to, reason] of [
        ['IN_PROGRESS', undefined],
        ['CANCELLED', 'No va'],
      ] as const) {
        const res = await move(waiting, to, reason).expect(403);
        expect(res.body.error.code).toBe('TRANSITION_NOT_ALLOWED');
      }
      const unschedule = await move(await createVisit(), 'DRAFT').expect(403);
      expect(unschedule.body.error.code).toBe('TRANSITION_NOT_ALLOWED');
    });

    it('con una versión vieja responde 409, como en la oficina', async () => {
      const order = await visit((await createVisit()).id);
      await officeMove(order, 'IN_PROGRESS').expect(200);
      const res = await move(order, 'IN_PROGRESS').expect(409);
      expect(res.body.error.code).toBe('WORK_ORDER_CHANGED');
    });
  });

  describe('equipo por identificar', () => {
    it('lista los equipos de la sede y vincula uno, una sola vez', async () => {
      const order = await started({ equipmentId: null });
      expect(order.equipment).toBeNull();

      const options = await api(diego)
        .get(`/my-visits/${order.id}/site-equipment`)
        .expect(200);
      expect(options.body.map((e: { id: string }) => e.id).sort()).toEqual(
        [local.equipmentId, secondEquipmentId].sort(),
      );

      const path = `/my-visits/${order.id}/equipment`;
      for (const equipmentId of [
        otherSite.equipmentId,
        foreign.equipmentId,
        NOWHERE,
      ]) {
        const res = await api(diego)
          .put(path, { version: order.version, equipmentId })
          .expect(422);
        expect(res.body.error.details.fields).toHaveProperty('equipmentId');
      }

      const linked = (
        await api(diego)
          .put(path, { version: order.version, equipmentId: secondEquipmentId })
          .expect(200)
      ).body as VisitResponse;
      expect(linked).toMatchObject({
        version: order.version + 1,
        equipment: { id: secondEquipmentId, location: 'Cámara de frío' },
      });

      const again = await api(diego)
        .put(path, { version: linked.version, equipmentId: local.equipmentId })
        .expect(409);
      expect(again.body.error.code).toBe('WORK_ORDER_HAS_EQUIPMENT');
      const list = await api(diego)
        .get(`/my-visits/${order.id}/site-equipment`)
        .expect(409);
      expect(list.body.error.code).toBe('WORK_ORDER_HAS_EQUIPMENT');

      // Queda en el historial de la orden, con quién lo identificó.
      const detail = await office().get(`/work-orders/${order.id}`).expect(200);
      expect(detail.body.events.at(-1)).toMatchObject({
        kind: 'EQUIPMENT_CHANGED',
        actor: { id: diegoId },
        changes: { from: null, to: { id: secondEquipmentId } },
      });
    });
  });

  describe('permisos y aislamiento (HU-05, §15.2)', () => {
    /** Todo lo que se puede pedir sobre una visita. */
    const everything = (
      token: string,
      order: VisitResponse,
      tenant = 'climasur',
    ) => {
      const client = api(token, tenant);
      const path = `/my-visits/${order.id}`;
      return [
        client.get(path),
        client.post(`${path}/transitions`, {
          version: order.version,
          to: 'ON_HOLD',
          reason: 'x',
        }),
        client.put(`${path}/checklist/${order.checklist[0]!.id}`, {
          done: true,
        }),
        client.put(`${path}/report`, { resultSummary: 'x' }),
        client.get(`${path}/site-equipment`),
        client.put(`${path}/equipment`, {
          version: order.version,
          equipmentId: local.equipmentId,
        }),
      ];
    };

    const expectNotFound = async (attempts: request.Test[]) => {
      for (const attempt of attempts) {
        const res = await attempt.expect(404);
        expect(res.body.error.code).toBe('WORK_ORDER_NOT_FOUND');
      }
    };

    it('otro técnico no ve ni toca mis visitas: responde como si no existieran', async () => {
      const order = await started({ equipmentId: null });
      await expectNotFound(everything(lucia, order));
      const list = await api(lucia).get('/my-visits').expect(200);
      expect(list.body.items).toEqual([]);
      // Nada cambió.
      expect(await visit(order.id)).toMatchObject({
        status: 'IN_PROGRESS',
        version: order.version,
        checklistProgress: { done: 0 },
      });
    });

    it('si me la reasignan deja de ser mía, también en el historial (decisión 5)', async () => {
      const paused = (
        await move(await started(), 'ON_HOLD', 'Falta un repuesto').expect(200)
      ).body as VisitResponse;
      await office()
        .put(`/work-orders/${paused.id}/schedule`, {
          version: paused.version,
          scheduledDate: day(1),
          assigneeId: luciaId,
        })
        .expect(200);

      await expectNotFound(everything(diego, paused));
      expect(
        (await api(diego).get('/my-visits').expect(200)).body.items,
      ).toEqual([]);

      const theirs = await visit(paused.id, lucia);
      expect(theirs).toMatchObject({
        status: 'SCHEDULED',
        scheduledDate: day(1),
      });
      const resumed = (
        await move(theirs, 'IN_PROGRESS', undefined, lucia).expect(200)
      ).body as VisitResponse;
      await finish(resumed, lucia);
      const history = await api(diego).get('/my-visits/history').expect(200);
      expect(history.body.total).toBe(0);
    });

    it('un borrador a mi nombre todavía no es una visita', async () => {
      const draft = await createVisit({ scheduledDate: null });
      expect(draft.status).toBe('DRAFT');
      await api(diego).get(`/my-visits/${draft.id}`).expect(404);
    });

    it('otra empresa no llega ni con los IDs', async () => {
      const order = await visit((await createVisit()).id);
      await expectNotFound(everything(bruno, order, 'frionorte'));
      await api(diego).get(`/my-visits/${NOWHERE}`).expect(404);
      // Un paso de otra orden no se puede tocar desde la mía.
      const mine = await started();
      const res = await api(diego)
        .put(`/my-visits/${mine.id}/checklist/${order.checklist[0]!.id}`, {
          done: true,
        })
        .expect(404);
      expect(res.body.error.code).toBe('CHECKLIST_ITEM_NOT_FOUND');
      // Y Diego no entra a Frío Norte.
      const outside = await api(diego, 'frionorte')
        .get('/my-visits')
        .expect(404);
      expect(outside.body.error.code).toBe('TENANT_NOT_FOUND');
    });

    it('sin sesión no hay acceso', async () => {
      await request(http)
        .get('/api/v1/my-visits')
        .set('X-Tenant', 'climasur')
        .expect(401);
    });
  });
});
