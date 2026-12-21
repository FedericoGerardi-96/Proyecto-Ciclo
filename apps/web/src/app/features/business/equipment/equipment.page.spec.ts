import type { EquipmentMaintenance } from '../../maintenance/maintenance';
import { carlos, detail, plan } from '../../maintenance/test-data';
import { NOW, page } from '../../work-orders/test-data';
import type { EquipmentHistoryItem } from '../../work-orders/work-orders';
import type { Customer, Equipment } from '../business';
import { type BusinessTestBed, button, choose, setUpBusiness } from '../test-helpers';
import { EquipmentPage } from './equipment.page';

const site = {
  id: 's1',
  name: 'Casa',
  streetAddress: 'Av. Cabildo 2150',
  addressDetails: '4° B',
  locality: 'CABA',
};
const equipment: Equipment = {
  id: 'e1',
  type: 'SPLIT',
  brand: 'Surrey',
  model: null,
  serialNumber: null,
  capacity: null,
  location: 'Dormitorio',
  notes: null,
  createdAt: '2026-12-08T12:00:00.000Z',
  updatedAt: '2026-12-08T12:00:00.000Z',
  site: { ...site, customer: { id: 'c1', displayName: 'Juan Pérez' } },
};
const customer: Customer = {
  id: 'c1',
  type: 'PERSON',
  displayName: 'Juan Pérez',
  contactName: null,
  contactPhone: null,
  contactEmail: null,
  notes: null,
  createdAt: '2026-12-08T12:00:00.000Z',
  updatedAt: '2026-12-08T12:00:00.000Z',
  sites: [
    {
      ...site,
      province: null,
      postalCode: null,
      accessNotes: null,
      equipmentCount: 1,
    },
  ],
};
const item = (over: Partial<EquipmentHistoryItem>): EquipmentHistoryItem => ({
  id: 'o1',
  number: 10,
  status: 'COMPLETED',
  statusReason: null,
  serviceType: 'REPAIR',
  priority: 'NORMAL',
  description: 'Hace ruido.',
  scheduledDate: '2026-12-12',
  windowStart: '09:00',
  windowEnd: '11:00',
  assignee: { id: 'm-diego', displayName: 'Diego Ruiz' },
  completedAt: '2026-12-12T14:00:00.000Z',
  resultSummary: 'Se ajustó el ventilador.',
  materials: [{ quantity: '1', description: 'Capacitor' }],
  ...over,
});

describe('EquipmentPage (historial de servicio)', () => {
  let t: BusinessTestBed;

  beforeEach(async () => {
    current = { current: null, previous: [] };
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    t = await setUpBusiness({ 'equipos/:equipmentId': EquipmentPage });
  });

  afterEach(() => {
    t.done();
    vi.useRealTimers();
  });

  const open = async () => {
    await t.harness.navigateByUrl('/climasur/equipos/e1');
    await t.tick();
    t.http.expectOne('/api/v1/equipment/e1').flush(equipment);
    await t.tick();
    t.http.expectOne('/api/v1/customers/c1').flush(customer);
    await t.tick();
    maintenance().flush(current);
  };
  const maintenance = () => t.http.expectOne('/api/v1/equipment/e1/maintenance');
  let current: EquipmentMaintenance = { current: null, previous: [] };
  const history = () =>
    t.http.expectOne(
      (r) => r.url === '/api/v1/equipment/e1/history' && r.params.get('pageSize') === '20',
    );

  it('muestra las órdenes del equipo, la más nueva primero, con resultado y materiales', async () => {
    await open();
    history().flush(
      page([
        item({}),
        item({
          id: 'o7',
          number: 7,
          status: 'SCHEDULED',
          scheduledDate: '2026-12-08',
          completedAt: null,
          resultSummary: null,
          materials: [],
          description: 'No enfría.',
        }),
      ]),
    );
    await t.settle();

    const text = t.el().textContent!;
    expect(text).toContain('Reparación #0010');
    expect(text).toContain('Finalizada');
    expect(text).toContain('Se ajustó el ventilador.');
    expect(text).toContain('Capacitor');
    // Agendada para un día que ya pasó: se ve como atrasada.
    expect(text).toContain('Atrasada');
    expect(text).toContain('Equipo cargado en Ciclo');
    expect(text.indexOf('#0010')).toBeLessThan(text.indexOf('#0007'));

    const links = [...t.el().querySelectorAll<HTMLAnchorElement>('a')].map((a) =>
      a.getAttribute('href'),
    );
    expect(links).toContain('/climasur/ordenes/o1');
    expect(links).toContain('/climasur/ordenes/nueva?equipo=e1');
  });

  it('sin órdenes lo dice, y si falla deja reintentar', async () => {
    await open();
    history().flush(null, { status: 500, statusText: 'Server Error' });
    await t.settle();
    button(t.el(), 'Reintentar').click();
    await t.tick();
    history().flush(page([]));
    await t.settle();
    expect(t.el().textContent).toContain('Todavía no hay órdenes para este equipo');
  });

  describe('próximo mantenimiento', () => {
    const links = () =>
      [...t.el().querySelectorAll<HTMLAnchorElement>('#ef-mant ~ * a, section a')].map((a) =>
        a.getAttribute('href'),
      );

    it('muestra el sugerido, su origen y el último contacto, con atajos a Mantenimientos', async () => {
      current = {
        current: detail({
          status: 'CONTACTED',
          lastContact: {
            id: 'k1',
            channel: 'WHATSAPP',
            outcome: 'NO_ANSWER',
            contactedAt: '2026-12-15T14:00:00.000Z',
            note: null,
            contactedBy: carlos,
          },
        }),
        previous: [
          plan({
            id: 'p0',
            status: 'DISMISSED',
            dueOn: '2026-06-10',
            dismissReason: 'Lo hace otra empresa',
            allowedActions: [],
          }),
        ],
      };
      await open();
      history().flush(page([]));
      await t.settle();

      const section = t.el().querySelector('[aria-labelledby="ef-mant"]')!;
      const text = section.textContent!;
      expect(text).toContain('Próximo mantenimiento');
      expect(text).toContain('Contactado');
      expect(text).toContain('Sugerido para el 22 dic');
      expect(text).toContain('En 5 días');
      expect(text).toContain('Cargado por Carlos Gómez');
      expect(text).toContain('WhatsApp · 15 dic · No contestó · Carlos');
      expect(links()).toContain('/climasur/mantenimientos?sede=s1&hoja=contactar');
      expect(links()).toContain('/climasur/mantenimientos?sede=s1&hoja=fecha&plan=p1');
      expect(links()).toContain('/climasur/mantenimientos?sede=s1&hoja=descartar&plan=p1');

      // Los anteriores, plegados.
      expect(text).not.toContain('Lo hace otra empresa');
      button(t.el(), 'mantenimientos anteriores (1)').click();
      await t.settle();
      expect(section.textContent).toContain('Era para el 10 jun');
      expect(section.textContent).toContain('Lo hace otra empresa');
    });

    it('sin uno, sugiere una fecha y lo guarda', async () => {
      await open();
      history().flush(page([]));
      await t.settle();

      expect(t.el().textContent).toContain('Sin mantenimiento sugerido');
      expect(t.el().textContent).not.toContain('Guardar sugerencia');
      choose(t.el(), '6 meses');
      await t.settle();
      expect(t.el().textContent).toContain('Queda sugerido para el 13 jun 2027');
      button(t.el(), 'Guardar sugerencia').click();
      await t.tick();

      const req = t.http.expectOne('/api/v1/maintenance-plans');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ equipmentId: 'e1', intervalMonths: 6 });
      req.flush({ plan: plan({ dueOn: '2027-06-17' }), replacedDueOn: null });
      await t.tick();
      maintenance().flush({ current: detail({ dueOn: '2027-06-17', timing: 'LATER' }), previous: [] });
      await t.settle();
      expect(t.el().textContent).toContain('Listo: sugerido para el 17 jun 2027.');
    });
  });
});
