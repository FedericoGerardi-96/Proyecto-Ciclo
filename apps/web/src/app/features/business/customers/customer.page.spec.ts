import type { Customer, EquipmentSummary, Site } from '../business';
import { type BusinessTestBed, setUpBusiness } from '../test-helpers';
import { CustomerPage } from './customer.page';

const site = (id: string, over: Partial<Site> = {}): Site => ({
  id,
  name: null,
  streetAddress: 'Av. San Martín 1234',
  addressDetails: null,
  locality: 'Lanús',
  province: 'Buenos Aires',
  postalCode: null,
  accessNotes: null,
  equipmentCount: 0,
  ...over,
});

const customer: Customer = {
  id: 'c1',
  type: 'PERSON',
  displayName: 'Juan Pérez',
  contactName: null,
  contactPhone: '11 5555-1234',
  contactEmail: null,
  notes: null,
  createdAt: '2026-11-01T12:00:00.000Z',
  updatedAt: '2026-11-01T12:00:00.000Z',
  sites: [
    site('s1', { name: 'Casa', equipmentCount: 1, accessNotes: 'Tocar timbre 2B' }),
    site('s2', { name: 'Local', streetAddress: 'Mitre 500', locality: 'Avellaneda' }),
  ],
};

const split: EquipmentSummary = {
  id: 'e1',
  type: 'SPLIT',
  brand: 'Surrey',
  model: 'Pria',
  serialNumber: null,
  capacity: null,
  location: 'Living',
  site: {
    id: 's1',
    name: 'Casa',
    streetAddress: 'Av. San Martín 1234',
    addressDetails: null,
    locality: 'Lanús',
    customer: { id: 'c1', displayName: 'Juan Pérez' },
  },
};

describe('CustomerPage', () => {
  let t: BusinessTestBed;

  beforeEach(async () => {
    t = await setUpBusiness({ 'clientes/:customerId': CustomerPage });
  });

  afterEach(() => t.done());

  const open = async (id: string) => {
    await t.harness.navigateByUrl(`/climasur/clientes/${id}`);
    await t.tick();
  };
  const expectEquipment = (id: string) =>
    t.http.expectOne((r) => r.url === '/api/v1/equipment' && r.params.get('customerId') === id);

  it('muestra cada sede con sus equipos y el teléfono para llamar', async () => {
    await open('c1');
    t.http.expectOne('/api/v1/customers/c1').flush(customer);
    expectEquipment('c1').flush({ items: [split], page: 1, pageSize: 100, total: 1 });
    await t.settle();

    const articles = [...t.el().querySelectorAll('article')];
    expect(articles).toHaveLength(2);
    expect(articles[0]!.textContent).toContain('Casa');
    expect(articles[0]!.textContent).toContain('Tocar timbre 2B');
    expect(articles[0]!.textContent).toContain('Split');
    expect(articles[0]!.textContent).toContain('Living');
    expect(articles[1]!.textContent).toContain('Todavía no hay equipos cargados en esta sede.');

    const add = [...articles[1]!.querySelectorAll('a')].find((a) =>
      a.textContent!.includes('Agregar equipo'),
    );
    expect(add!.getAttribute('href')).toBe('/climasur/equipos/nuevo?sede=s2');
    expect(t.el().querySelector('a[href^="tel:"]')).not.toBeNull();
  });

  it('muestra «No encontramos este cliente» si no existe o es de otra empresa', async () => {
    await open('otro');
    t.http
      .expectOne('/api/v1/customers/otro')
      .flush(null, { status: 404, statusText: 'Not Found' });
    expectEquipment('otro').flush({ items: [], page: 1, pageSize: 100, total: 0 });
    await t.settle();
    expect(t.el().textContent).toContain('No encontramos este cliente');
  });
});
