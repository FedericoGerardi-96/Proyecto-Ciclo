import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import type { Equipment, SiteDetail } from '../business/business';
import {
  type BusinessTestBed,
  button,
  choose,
  setUpBusiness,
  submit,
  type,
  validationError,
} from '../business/test-helpers';
import { FlashService } from '../shell/flash.service';
import { MEMBERS, NOW, order, page, summary } from './test-data';
import { WorkOrderFormPage } from './work-order-form.page';

const site: SiteDetail = {
  id: 's1',
  name: 'Casa',
  streetAddress: 'Av. Cabildo 2150',
  addressDetails: '4° B',
  locality: 'CABA',
  province: null,
  postalCode: null,
  accessNotes: null,
  equipmentCount: 1,
  customer: { id: 'c1', type: 'PERSON', displayName: 'Juan Pérez' },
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
  createdAt: '2026-12-01T12:00:00.000Z',
  updatedAt: '2026-12-01T12:00:00.000Z',
  site: {
    id: 's1',
    name: 'Casa',
    streetAddress: 'Av. Cabildo 2150',
    addressDetails: '4° B',
    locality: 'CABA',
    customer: { id: 'c1', displayName: 'Juan Pérez' },
  },
};

describe('WorkOrderFormPage', () => {
  let t: BusinessTestBed;
  let router: Router;
  let flash: FlashService;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    t = await setUpBusiness({
      'ordenes/nueva': WorkOrderFormPage,
      'ordenes/:orderId/editar': WorkOrderFormPage,
    });
    router = TestBed.inject(Router);
    flash = TestBed.inject(FlashService);
  });

  /** Fecha y hora avisan con `change`, como en el navegador. */
  const change = (selector: string, value: string) => {
    const input = t.el().querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('change'));
  };

  afterEach(() => {
    t.done();
    vi.useRealTimers();
  });

  const isOrders =
    (params: Record<string, string>) =>
    (r: { url: string; params: { get(k: string): string | null } }) =>
      r.url === '/api/v1/work-orders' &&
      Object.entries(params).every(([k, v]) => r.params.get(k) === v);

  /** Alta desde la ficha del equipo: sede y equipo ya elegidos. */
  const openFromEquipment = async (openOrders = page([summary()])) => {
    await t.harness.navigateByUrl('/climasur/ordenes/nueva?equipo=e1');
    await t.tick();
    t.http.expectOne('/api/v1/tenants/current/members').flush(MEMBERS);
    t.http.expectOne('/api/v1/equipment/e1').flush(equipment);
    await t.tick();
    t.http.expectOne('/api/v1/sites/s1').flush(site);
    await t.tick();
    t.http
      .expectOne((r) => r.url === '/api/v1/equipment' && r.params.get('siteId') === 's1')
      .flush(page([{ ...equipment }]));
    t.http.expectOne(isOrders({ equipmentId: 'e1' })).flush(openOrders);
    await t.settle();
  };

  it('desde un equipo, viene con la sede y el equipo elegidos y avisa si ya tiene una orden abierta', async () => {
    await openFromEquipment();
    const text = t.el().textContent!;
    expect(text).toContain('Juan Pérez · Casa');
    expect(text).toContain('Este equipo ya tiene una orden abierta');
    expect(text).toContain('#0007');
    const checked = t.el().querySelector<HTMLInputElement>('input[type="radio"]:checked')!;
    expect(checked.closest('label')!.textContent).toContain('Split Surrey');
  });

  it('valida lo obligatorio y guarda sin agendar', async () => {
    await openFromEquipment(page([]));
    submit(t.el());
    await t.settle();
    const text = t.el().textContent!;
    expect(text).toContain('Elegí el tipo de servicio.');
    expect(text).toContain('Contá qué hay que hacer.');
    t.http.expectNone('/api/v1/work-orders');

    choose(t.el(), 'Reparación');
    type(t.el(), '#f-desc', '  Hace ruido al arrancar.  ');
    await t.settle();
    submit(t.el());
    await t.tick();

    const req = t.http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/work-orders');
    expect(req.request.body).toEqual({
      customerSiteId: 's1',
      equipmentId: 'e1',
      serviceType: 'REPAIR',
      priority: 'NORMAL',
      description: 'Hace ruido al arrancar.',
      scheduledDate: null,
      windowStart: null,
      windowEnd: null,
      assigneeId: null,
    });
    const show = vi.spyOn(flash, 'show');
    req.flush(order({ id: 'o9', status: 'DRAFT', assignee: null }));
    await t.settle();
    expect(show).toHaveBeenCalledWith('Orden guardada sin agendar.');
    expect(router.url).toBe('/climasur/ordenes/o9');
  });

  it('con fecha pide técnico, y lleva fecha, horario y técnico de la agenda', async () => {
    await openFromEquipment(page([]));
    choose(t.el(), 'Revisión');
    type(t.el(), '#f-desc', 'Revisar pérdidas.');
    change('#f-fecha', '2026-12-14');
    await t.tick();
    // Al elegir el día se piden las visitas de ese día, para mostrar la carga de cada técnico.
    t.http
      .expectOne(
        (r) => r.url === '/api/v1/work-orders' && r.params.get('dateFrom') === '2026-12-14',
      )
      .flush(page([]));
    await t.settle();
    submit(t.el());
    await t.settle();
    expect(t.el().textContent).toContain('Elegí quién va o sacá la fecha');
    t.http.expectNone((r) => r.method === 'POST');

    choose(t.el(), 'Lucía Benítez');
    change('#f-fecha-d', '09:00');
    change('#f-fecha-a', '11:00');
    await t.settle();
    submit(t.el());
    await t.tick();
    const req = t.http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/work-orders');
    expect(req.request.body).toMatchObject({
      serviceType: 'INSPECTION',
      scheduledDate: '2026-12-14',
      windowStart: '09:00',
      windowEnd: '11:00',
      assigneeId: 'm-lucia',
    });
    req.flush(
      ...(Object.values(validationError({ assigneeId: ['No puede recibir visitas'] })) as [
        object,
        object,
      ]),
    );
    await t.settle();
    expect(router.url).toBe('/climasur/ordenes/nueva?equipo=e1');
    expect(t.el().querySelector('#form-errors')).toBeTruthy();
  });

  it('al editar, guarda con la versión y vuelve a la ficha', async () => {
    await t.harness.navigateByUrl('/climasur/ordenes/o1/editar');
    await t.tick();
    t.http.expectOne('/api/v1/tenants/current/members').flush(MEMBERS);
    t.http.expectOne('/api/v1/work-orders/o1').flush(order());
    await t.tick();
    t.http
      .expectOne((r) => r.url === '/api/v1/equipment' && r.params.get('siteId') === 's1')
      .flush(page([{ ...equipment }]));
    await t.settle();

    expect(t.el().textContent).toContain('Visita: Hoy, 9 a 11 h, con Diego Ruiz.');
    choose(t.el(), 'Urgente');
    await t.settle();
    button(t.el(), 'Guardar').click();
    await t.tick();
    const req = t.http.expectOne((r) => r.method === 'PATCH');
    expect(req.request.body).toEqual({
      version: 3,
      equipmentId: 'e1',
      serviceType: 'REPAIR',
      priority: 'URGENT',
      description: 'No enfría.',
    });
    req.flush(order({ priority: 'URGENT' }));
    await t.settle();
    expect(router.url).toBe('/climasur/ordenes/o1');
  });
});
