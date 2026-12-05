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
 * API de clientes, sedes y equipos (Hito 2, incremento 2; HU-02, §12 y
 * §15.2). Escenario: ClimaSur (Ana propietaria, un coordinador y un técnico)
 * y Frío Norte (Bruno propietario), con datos independientes.
 */
describe('Clientes, sedes y equipos: API (integración con PostgreSQL)', () => {
  let ctx: TestApp;
  let http: App;

  let ana: string; // propietaria de ClimaSur
  let bruno: string; // propietario de Frío Norte
  let coordinator: string; // coordinador de ClimaSur
  let technician: string; // técnico de ClimaSur

  beforeAll(async () => {
    ctx = await createTestApp();
    http = ctx.app.getHttpServer() as App;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  const login = async (email: string): Promise<string> =>
    sessionTokenFrom(
      await request(http).post('/api/v1/auth/login').send({ email, password: MEMBER_PASSWORD }).expect(200),
    )!;

  /** Request autenticado con empresa activa (por defecto, el coordinador en ClimaSur). */
  const api = (token = coordinator, tenant = 'climasur') => ({
    get: (path: string) => request(http).get(`/api/v1${path}`).set('Cookie', cookie(token)).set('X-Tenant', tenant),
    post: (path: string, body: object) =>
      request(http).post(`/api/v1${path}`).set('Cookie', cookie(token)).set('X-Tenant', tenant).send(body),
    patch: (path: string, body: object) =>
      request(http).patch(`/api/v1${path}`).set('Cookie', cookie(token)).set('X-Tenant', tenant).send(body),
  });

  interface Created {
    customerId: string;
    siteId: string;
  }

  /** Cliente con una sede, por la API. */
  const createCustomer = async (
    displayName: string,
    site: Record<string, unknown> = {},
    client = api(),
  ): Promise<Created> => {
    const res = await client
      .post('/customers', {
        type: 'BUSINESS',
        displayName,
        site: { streetAddress: 'Av. Rivadavia 1234', locality: 'CABA', ...site },
      })
      .expect(201);
    return { customerId: res.body.id, siteId: res.body.sites[0].id };
  };

  const createEquipment = async (siteId: string, data: Record<string, unknown> = {}, client = api()) =>
    (await client.post('/equipment', { customerSiteId: siteId, type: 'SPLIT', ...data }).expect(201)).body as {
      id: string;
    };

  beforeEach(async () => {
    await resetDatabase(ctx.admin);

    const climaSur = registration({ companyName: 'ClimaSur', slug: 'climasur', email: 'ana@climasur.com' });
    ana = sessionTokenFrom(await request(http).post('/api/v1/auth/register').send(climaSur).expect(201))!;

    const frioNorte = registration({ companyName: 'Frío Norte', slug: 'frionorte', email: 'bruno@frionorte.com' });
    bruno = sessionTokenFrom(await request(http).post('/api/v1/auth/register').send(frioNorte).expect(201))!;

    coordinator = await login((await addMember(ctx, { tenantSlug: 'climasur', role: 'COORDINATOR' })).email);
    technician = await login((await addMember(ctx, { tenantSlug: 'climasur', role: 'TECHNICIAN' })).email);
  });

  describe('criterio de aceptación del hito (HU-02)', () => {
    it('el coordinador registra cliente, sede y un equipo sin serie, y lo encuentra por cliente, sede o equipo', async () => {
      const customer = await api()
        .post('/customers', {
          type: 'PERSON',
          displayName: 'Juan Benítez',
          contactPhone: '+54 11 5555-0101',
          site: { name: 'Casa', streetAddress: 'Av. Cabildo 2150', addressDetails: '4° B', locality: 'Belgrano' },
        })
        .expect(201);
      expect(customer.body).toMatchObject({
        type: 'PERSON',
        displayName: 'Juan Benítez',
        contactEmail: null,
        sites: [{ name: 'Casa', streetAddress: 'Av. Cabildo 2150', locality: 'Belgrano', equipmentCount: 0 }],
      });
      const siteId = customer.body.sites[0].id as string;

      const equipment = await api().post('/equipment', { customerSiteId: siteId, type: 'WINDOW' }).expect(201);
      expect(equipment.body).toMatchObject({
        type: 'WINDOW',
        brand: null,
        serialNumber: null,
        capacity: null,
        site: { id: siteId, streetAddress: 'Av. Cabildo 2150', customer: { displayName: 'Juan Benítez' } },
      });

      // Por cliente (sin acento), por sede y por la ubicación del propio equipo.
      for (const search of ['benitez', 'CABILDO', 'belgrano juan']) {
        const found = await api().get(`/equipment?search=${encodeURIComponent(search)}`).expect(200);
        expect(found.body.items.map((e: { id: string }) => e.id), search).toEqual([equipment.body.id]);
      }
      const bySite = await api().get(`/equipment?siteId=${siteId}`).expect(200);
      expect(bySite.body.total).toBe(1);

      const ficha = await api().get(`/customers/${customer.body.id}`).expect(200);
      expect(ficha.body.sites[0].equipmentCount).toBe(1);
    });
  });

  describe('clientes', () => {
    it('normaliza el alta: recorta textos, email en minúsculas y vacíos como null', async () => {
      const res = await api()
        .post('/customers', {
          type: 'BUSINESS',
          displayName: '  Panadería La Espiga  ',
          contactName: '   ',
          contactEmail: ' Ventas@LaEspiga.com ',
        })
        .expect(201);
      expect(res.body).toMatchObject({
        displayName: 'Panadería La Espiga',
        contactName: null,
        contactEmail: 'ventas@laespiga.com',
        sites: [],
      });
    });

    it('rechaza datos inválidos y campos no declarados (ningún tenantId de contrabando)', async () => {
      const invalid = await api().post('/customers', { type: 'EMPRESA', displayName: '' }).expect(422);
      expect(Object.keys(invalid.body.error.details.fields).sort()).toEqual(['displayName', 'type']);

      const smuggled = await api()
        .post('/customers', { type: 'PERSON', displayName: 'Intruso', tenantId: '00000000-0000-7000-8000-000000000000' })
        .expect(422);
      expect(smuggled.body.error.details.fields).toHaveProperty('tenantId');

      const badSite = await api()
        .post('/customers', { type: 'PERSON', displayName: 'Sin calle', site: { locality: 'CABA' } })
        .expect(422);
      expect(badSite.body.error.details.fields).toHaveProperty(['site.streetAddress']);
      // Todo o nada: el cliente no quedó creado sin su sede.
      expect(await ctx.admin.customer.count()).toBe(0);
    });

    it('edita parcialmente: lo ausente no cambia, null borra un opcional y un obligatorio no se puede vaciar', async () => {
      const { customerId } = await createCustomer('Consorcio Rivadavia');
      await api().patch(`/customers/${customerId}`, { contactPhone: '+54 11 4444-0000', notes: 'Portero' }).expect(200);

      const res = await api().patch(`/customers/${customerId}`, { contactPhone: null }).expect(200);
      expect(res.body).toMatchObject({ displayName: 'Consorcio Rivadavia', contactPhone: null, notes: 'Portero' });

      await api().patch(`/customers/${customerId}`, { displayName: null }).expect(422);
      await api().patch(`/customers/${customerId}`, { displayName: '  ' }).expect(422);
      await api().patch(`/customers/${customerId}`, { type: null }).expect(422);
    });

    it('lista paginada por nombre, con total', async () => {
      for (let i = 1; i <= 25; i++) {
        await api().post('/customers', { type: 'PERSON', displayName: `Cliente ${String(i).padStart(2, '0')}` });
      }

      const first = await api().get('/customers?pageSize=10').expect(200);
      expect(first.body).toMatchObject({ page: 1, pageSize: 10, total: 25 });
      expect(first.body.items).toHaveLength(10);
      expect(first.body.items[0]).toMatchObject({ displayName: 'Cliente 01', siteCount: 0, localities: [] });

      const last = await api().get('/customers?page=3&pageSize=10').expect(200);
      expect(last.body.items.map((c: { displayName: string }) => c.displayName)).toEqual([
        'Cliente 21',
        'Cliente 22',
        'Cliente 23',
        'Cliente 24',
        'Cliente 25',
      ]);

      const byDefault = await api().get('/customers').expect(200);
      expect(byDefault.body.pageSize).toBe(20);

      await api().get('/customers?pageSize=101').expect(422);
      await api().get('/customers?page=0').expect(422);
      await api().get(`/customers?search=${'x'.repeat(101)}`).expect(422);
    });

    it('busca sin distinguir acentos ni mayúsculas, por cliente o por dirección de sus sedes', async () => {
      await createCustomer('María Núñez', { streetAddress: 'Güemes 1200', locality: 'Avellaneda' });
      await createCustomer('Panadería La Espiga', { streetAddress: 'Av. Mitre 845', locality: 'Avellaneda' });
      await createCustomer('Estudio Contable', { streetAddress: 'Corrientes 500', locality: 'Córdoba' });

      const names = async (search: string) =>
        (await api().get(`/customers?search=${encodeURIComponent(search)}`).expect(200)).body.items.map(
          (c: { displayName: string }) => c.displayName,
        );

      expect(await names('nunez')).toEqual(['María Núñez']);
      expect(await names('MARÍA')).toEqual(['María Núñez']);
      expect(await names('guemes')).toEqual(['María Núñez']);
      expect(await names('avellaneda')).toEqual(['María Núñez', 'Panadería La Espiga']);
      // Cada palabra debe aparecer (en el cliente o en una sede).
      expect(await names('avellaneda espiga')).toEqual(['Panadería La Espiga']);
      expect(await names('cordoba')).toEqual(['Estudio Contable']);
      expect(await names('inexistente')).toEqual([]);

      // El listado trae las localidades de las sedes, para reconocer al cliente.
      const [espiga] = (await api().get('/customers?search=espiga').expect(200)).body.items;
      expect(espiga).toMatchObject({ siteCount: 1, localities: ['Avellaneda'] });
    });

    it('los comodines de LIKE se buscan literalmente', async () => {
      await createCustomer('Ferretería 100% Frío');
      await createCustomer('Taller_Norte');
      await createCustomer('Otro cliente');

      const names = async (search: string) =>
        (await api().get(`/customers?search=${encodeURIComponent(search)}`).expect(200)).body.items.map(
          (c: { displayName: string }) => c.displayName,
        );

      expect(await names('%')).toEqual(['Ferretería 100% Frío']);
      expect(await names('_')).toEqual(['Taller_Norte']);
      expect(await names('r_n')).toEqual(['Taller_Norte']);
    });
  });

  describe('sedes', () => {
    it('agrega, consulta y edita una sede del cliente', async () => {
      const { customerId } = await createCustomer('Sofía Herrera');

      const added = await api()
        .post(`/customers/${customerId}/sites`, {
          name: 'Casa de fin de semana',
          streetAddress: 'Los Álamos 45',
          locality: 'Villa Carlos Paz',
          province: 'Córdoba',
        })
        .expect(201);
      expect(added.body).toMatchObject({ name: 'Casa de fin de semana', equipmentCount: 0, postalCode: null });

      const edited = await api()
        .patch(`/sites/${added.body.id}`, { accessNotes: 'Llave en la casa de al lado', name: null })
        .expect(200);
      expect(edited.body).toMatchObject({
        name: null,
        streetAddress: 'Los Álamos 45',
        accessNotes: 'Llave en la casa de al lado',
        customer: { id: customerId, type: 'BUSINESS', displayName: 'Sofía Herrera' },
      });

      await api().patch(`/sites/${added.body.id}`, { locality: '' }).expect(422);

      const ficha = await api().get(`/customers/${customerId}`).expect(200);
      expect(ficha.body.sites.map((s: { streetAddress: string }) => s.streetAddress)).toEqual([
        'Av. Rivadavia 1234',
        'Los Álamos 45',
      ]);
    });

    it('un id mal formado es 400 y uno inexistente es 404', async () => {
      await api().get('/sites/no-es-un-uuid').expect(400);
      const res = await api().get('/sites/00000000-0000-7000-8000-000000000000').expect(404);
      expect(res.body.error.code).toBe('SITE_NOT_FOUND');
      await api()
        .post('/customers/00000000-0000-7000-8000-000000000000/sites', { streetAddress: 'X 1', locality: 'Y' })
        .expect(404);
    });
  });

  describe('equipos', () => {
    it('registra capacidad con valor y unidad, la valida y la puede borrar', async () => {
      const { siteId } = await createCustomer('Juan Pérez');
      const created = await createEquipment(siteId, {
        brand: 'BGH',
        serialNumber: 'SN-1',
        capacity: { value: 3000, unit: 'FRIGORIAS_H' },
        location: 'Living',
      });
      const ficha = await api().get(`/equipment/${created.id}`).expect(200);
      expect(ficha.body).toMatchObject({
        brand: 'BGH',
        capacity: { value: 3000, unit: 'FRIGORIAS_H' },
        notes: null,
        site: { id: siteId, customer: { displayName: 'Juan Pérez' } },
      });

      await api().post('/equipment', { customerSiteId: siteId, type: 'SPLIT', capacity: { value: 3000 } }).expect(422);
      await api()
        .post('/equipment', { customerSiteId: siteId, type: 'SPLIT', capacity: { value: 0, unit: 'KW' } })
        .expect(422);
      await api()
        .post('/equipment', { customerSiteId: siteId, type: 'SPLIT', capacity: { value: 3.555, unit: 'KW' } })
        .expect(422);

      const cleared = await api().patch(`/equipment/${created.id}`, { capacity: null, brand: '' }).expect(200);
      expect(cleared.body).toMatchObject({ capacity: null, brand: null, serialNumber: 'SN-1' });
    });

    it('el número de serie puede repetirse', async () => {
      const { siteId } = await createCustomer('Juan Pérez');
      await createEquipment(siteId, { serialNumber: 'SN-1' });
      await createEquipment(siteId, { serialNumber: 'SN-1' });
      const res = await api().get('/equipment?search=sn-1').expect(200);
      expect(res.body.total).toBe(2);
    });

    it('mueve un equipo a otra sede de la empresa', async () => {
      const first = await createCustomer('Juan Pérez');
      const second = await createCustomer('Panadería La Espiga');
      const equipment = await createEquipment(first.siteId);

      const moved = await api().patch(`/equipment/${equipment.id}`, { customerSiteId: second.siteId }).expect(200);
      expect(moved.body.site).toMatchObject({ id: second.siteId, customer: { displayName: 'Panadería La Espiga' } });
    });

    it('filtra por sede, cliente y tipo; más recientes primero', async () => {
      const a = await createCustomer('Cliente A');
      const b = await createCustomer('Cliente B');
      const split = await createEquipment(a.siteId, { type: 'SPLIT' });
      const rooftop = await createEquipment(a.siteId, { type: 'ROOFTOP' });
      await createEquipment(b.siteId, { type: 'SPLIT' });

      const ids = async (query: string) =>
        (await api().get(`/equipment?${query}`).expect(200)).body.items.map((e: { id: string }) => e.id);

      expect(await ids(`customerId=${a.customerId}`)).toEqual([rooftop.id, split.id]);
      expect(await ids(`siteId=${a.siteId}&type=SPLIT`)).toEqual([split.id]);
      await api().get('/equipment?siteId=no-es-uuid').expect(422);
      await api().get('/equipment?type=HELADERA').expect(422);
    });

    it('una sede inexistente es un dato inválido', async () => {
      const res = await api()
        .post('/equipment', { customerSiteId: '00000000-0000-7000-8000-000000000000', type: 'SPLIT' })
        .expect(422);
      expect(res.body.error.details.fields).toEqual({ customerSiteId: ['La sede no existe'] });
    });
  });

  describe('permisos por rol', () => {
    it('la propietaria también gestiona clientes y equipos', async () => {
      const { siteId } = await createCustomer('Juan Pérez', {}, api(ana));
      await createEquipment(siteId, {}, api(ana));
      expect((await api(ana).get('/equipment').expect(200)).body.total).toBe(1);
    });

    it('el técnico no accede a clientes, sedes ni equipos (hasta las órdenes del Hito 3)', async () => {
      const { customerId, siteId } = await createCustomer('Juan Pérez');
      const equipment = await createEquipment(siteId);
      const tech = api(technician);

      const attempts = {
        'GET /customers': tech.get('/customers'),
        'GET /customers/:id': tech.get(`/customers/${customerId}`),
        'POST /customers': tech.post('/customers', { type: 'PERSON', displayName: 'X' }),
        'PATCH /customers/:id': tech.patch(`/customers/${customerId}`, { displayName: 'X' }),
        'POST /customers/:id/sites': tech.post(`/customers/${customerId}/sites`, { streetAddress: 'X 1', locality: 'Y' }),
        'GET /sites/:id': tech.get(`/sites/${siteId}`),
        'PATCH /sites/:id': tech.patch(`/sites/${siteId}`, { name: 'X' }),
        'GET /equipment': tech.get('/equipment'),
        'GET /equipment/:id': tech.get(`/equipment/${equipment.id}`),
        'POST /equipment': tech.post('/equipment', { customerSiteId: siteId, type: 'SPLIT' }),
        'PATCH /equipment/:id': tech.patch(`/equipment/${equipment.id}`, { brand: 'X' }),
      };
      for (const [route, attempt] of Object.entries(attempts)) {
        const res = await attempt;
        expect(res.status, route).toBe(403);
        expect(res.body.error.code, route).toBe('FORBIDDEN_ROLE');
      }
      expect(await ctx.admin.customer.count()).toBe(1);
    });

    it('sin sesión es 401 y sin empresa es 400', async () => {
      await request(http).get('/api/v1/customers').set('X-Tenant', 'climasur').expect(401);
      const res = await request(http).get('/api/v1/equipment').set('Cookie', cookie(coordinator)).expect(400);
      expect(res.body.error.code).toBe('TENANT_REQUIRED');
    });
  });

  describe('aislamiento entre empresas', () => {
    it('otra empresa no ve, no edita ni usa los clientes, sedes y equipos ajenos', async () => {
      const { customerId, siteId } = await createCustomer('Juan Pérez', { streetAddress: 'Av. Cabildo 2150' });
      const equipment = await createEquipment(siteId, { brand: 'BGH' });
      const frio = api(bruno, 'frionorte');

      // Listados y búsquedas: nada ajeno, ni filtrando por ids ajenos.
      expect((await frio.get('/customers').expect(200)).body.total).toBe(0);
      expect((await frio.get('/customers?search=perez').expect(200)).body.total).toBe(0);
      expect((await frio.get('/equipment?search=bgh').expect(200)).body.total).toBe(0);
      expect((await frio.get(`/equipment?siteId=${siteId}`).expect(200)).body.total).toBe(0);
      expect((await frio.get(`/equipment?customerId=${customerId}`).expect(200)).body.total).toBe(0);

      // Por id: 404, igual que si no existiera.
      expect((await frio.get(`/customers/${customerId}`).expect(404)).body.error.code).toBe('CUSTOMER_NOT_FOUND');
      await frio.patch(`/customers/${customerId}`, { displayName: 'Hackeado' }).expect(404);
      await frio.post(`/customers/${customerId}/sites`, { streetAddress: 'Intrusa 1', locality: 'X' }).expect(404);
      await frio.get(`/sites/${siteId}`).expect(404);
      await frio.patch(`/sites/${siteId}`, { name: 'Hackeada' }).expect(404);
      expect((await frio.get(`/equipment/${equipment.id}`).expect(404)).body.error.code).toBe('EQUIPMENT_NOT_FOUND');
      await frio.patch(`/equipment/${equipment.id}`, { brand: 'Hackeado' }).expect(404);

      // No puede colgar un equipo propio de una sede ajena, ni mover uno suyo hacia ella.
      await frio.post('/equipment', { customerSiteId: siteId, type: 'SPLIT' }).expect(422);
      const own = await createCustomer('Cliente de Frío Norte', {}, frio);
      const ownEquipment = await createEquipment(own.siteId, {}, frio);
      await frio.patch(`/equipment/${ownEquipment.id}`, { customerSiteId: siteId }).expect(422);

      // Nada cambió en ClimaSur.
      const ficha = await api().get(`/customers/${customerId}`).expect(200);
      expect(ficha.body).toMatchObject({ displayName: 'Juan Pérez', sites: [{ name: null, equipmentCount: 1 }] });
      expect((await api().get(`/equipment/${equipment.id}`).expect(200)).body.brand).toBe('BGH');
      expect(await ctx.admin.equipment.count({ where: { customerSiteId: siteId } })).toBe(1);
    });

    it('una persona sin membresía no puede elegir la empresa ajena', async () => {
      const res = await api(bruno, 'climasur').get('/customers').expect(404);
      expect(res.body.error.code).toBe('TENANT_NOT_FOUND');
    });
  });
});
