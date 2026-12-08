import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { FlashService } from '../../shell/flash.service';
import type { Customer, Equipment, Site, SiteDetail } from '../business';
import { type BusinessTestBed, button, choose, setUpBusiness, submit, type } from '../test-helpers';
import { EquipmentFormPage } from './equipment-form.page';

const site: Site = {
  id: 's1',
  name: 'Casa',
  streetAddress: 'Av. San Martín 1234',
  addressDetails: null,
  locality: 'Lanús',
  province: 'Buenos Aires',
  postalCode: null,
  accessNotes: null,
  equipmentCount: 1,
};
const siteDetail: SiteDetail = {
  ...site,
  customer: { id: 'c1', type: 'PERSON', displayName: 'Juan Pérez' },
};
const customer: Customer = {
  id: 'c1',
  type: 'PERSON',
  displayName: 'Juan Pérez',
  contactName: null,
  contactPhone: null,
  contactEmail: null,
  notes: null,
  createdAt: '2026-11-01T12:00:00.000Z',
  updatedAt: '2026-11-01T12:00:00.000Z',
  sites: [site],
};
const equipment: Equipment = {
  id: 'e1',
  type: 'SPLIT',
  brand: 'Surrey',
  model: 'Pria',
  serialNumber: null,
  capacity: { value: 2250, unit: 'FRIGORIAS_H' },
  location: 'Living',
  notes: null,
  createdAt: '2026-11-01T12:00:00.000Z',
  updatedAt: '2026-11-01T12:00:00.000Z',
  site: {
    id: 's1',
    name: 'Casa',
    streetAddress: 'Av. San Martín 1234',
    addressDetails: null,
    locality: 'Lanús',
    customer: { id: 'c1', displayName: 'Juan Pérez' },
  },
};

describe('EquipmentFormPage', () => {
  let t: BusinessTestBed;
  let router: Router;
  let flash: FlashService;

  beforeEach(async () => {
    t = await setUpBusiness({
      'equipos/nuevo': EquipmentFormPage,
      'equipos/:equipmentId/editar': EquipmentFormPage,
    });
    router = TestBed.inject(Router);
    flash = TestBed.inject(FlashService);
  });

  afterEach(() => t.done());

  /** Alta desde una sede: la sede ya viene elegida. */
  const openFromSite = async () => {
    await t.harness.navigateByUrl('/climasur/equipos/nuevo?sede=s1');
    await t.tick();
    t.http.expectOne('/api/v1/sites/s1').flush(siteDetail);
    await t.settle();
  };

  it('pide valor y unidad de la capacidad juntos, y guarda con la sede del link', async () => {
    await openFromSite();
    expect(t.el().textContent).toContain('Juan Pérez');

    choose(t.el(), 'Split');
    type(t.el(), '#f-brand', ' Surrey ');
    type(t.el(), '#f-capacityValue', '2250');
    await t.settle();
    submit(t.el());
    await t.settle();
    expect(t.el().textContent).toContain('Elegí la unidad: la capacidad va con valor y unidad.');
    t.http.expectNone('/api/v1/equipment');

    type(t.el(), '#f-capacityValue', '5,3');
    choose(t.el(), 'kW');
    await t.settle();
    submit(t.el());
    await t.tick();

    const req = t.http.expectOne('/api/v1/equipment');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      customerSiteId: 's1',
      type: 'SPLIT',
      brand: 'Surrey',
      model: null,
      serialNumber: null,
      capacity: { value: 5.3, unit: 'KW' },
      location: null,
      notes: null,
    });
    req.flush({ ...equipment, id: 'e2' });
    await t.settle();

    expect(router.url).toBe('/climasur/clientes/c1/sedes/s1');
    expect(flash.message()).toBe('Equipo agregado a la sede.');
  });

  it('«Guardar y cargar otro» deja el formulario vacío en la misma sede', async () => {
    // jsdom no implementa el scroll.
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    await openFromSite();
    choose(t.el(), 'Split');
    type(t.el(), '#f-model', 'Pria');
    await t.settle();
    button(t.el(), 'Guardar y cargar otro').click();
    await t.tick();

    const req = t.http.expectOne('/api/v1/equipment');
    expect(req.request.body).toMatchObject({ customerSiteId: 's1', type: 'SPLIT', model: 'Pria' });
    req.flush({ ...equipment, id: 'e2' });
    await t.settle();

    expect(router.url).toBe('/climasur/equipos/nuevo?sede=s1');
    expect(flash.message()).toBe('Equipo agregado. Ya podés cargar el siguiente en la misma sede.');
    expect(t.el().querySelector<HTMLInputElement>('#f-model')!.value).toBe('');
    expect(t.el().textContent).toContain('Juan Pérez');
    // Sin errores a la vista hasta que vuelva a guardar.
    expect(t.el().querySelector('#form-errors')).toBeNull();
  });

  it('sin sede en el link, busca el cliente y elige su única sede', async () => {
    await t.harness.navigateByUrl('/climasur/equipos/nuevo');
    await t.tick();
    t.http
      .expectOne((r) => r.url === '/api/v1/customers' && !r.params.has('search'))
      .flush({ items: [], page: 1, pageSize: 6, total: 0 });
    await t.settle();

    // Sin sede elegida, no se puede guardar.
    submit(t.el());
    await t.settle();
    expect(t.el().textContent).toContain('Elegí el cliente y la sede donde está el equipo.');

    type(t.el(), '#f-pick', 'perez');
    await t.tick(300);
    t.http
      .expectOne((r) => r.url === '/api/v1/customers' && r.params.get('search') === 'perez')
      .flush({
        items: [
          {
            id: 'c1',
            type: 'PERSON',
            displayName: 'Juan Pérez',
            contactName: null,
            contactPhone: null,
            contactEmail: null,
            siteCount: 1,
            localities: ['Lanús'],
          },
        ],
        page: 1,
        pageSize: 6,
        total: 1,
      });
    await t.settle();

    button(t.el(), 'Juan Pérez').click();
    await t.tick();
    t.http.expectOne('/api/v1/customers/c1').flush(customer);
    await t.settle();

    expect(t.el().textContent).toContain('Av. San Martín 1234');
    expect(t.el().textContent).not.toContain('Elegí el cliente y la sede');
    // Falta solo el tipo.
    expect(t.el().textContent).toContain('Elegí el tipo de equipo.');
  });

  it('edita y avisa «Cambios guardados.» si sigue en la misma sede', async () => {
    await t.harness.navigateByUrl('/climasur/equipos/e1/editar');
    await t.tick();
    t.http.expectOne('/api/v1/equipment/e1').flush(equipment);
    await t.settle();

    expect(t.el().querySelector<HTMLInputElement>('#f-capacityValue')!.value).toBe('2250');
    button(t.el(), 'Borrar capacidad').click();
    await t.settle();
    submit(t.el());
    await t.tick();

    const req = t.http.expectOne('/api/v1/equipment/e1');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toMatchObject({
      customerSiteId: 's1',
      capacity: null,
      location: 'Living',
    });
    req.flush({ ...equipment, capacity: null });
    await t.settle();

    expect(router.url).toBe('/climasur/equipos/e1');
    expect(flash.message()).toBe('Cambios guardados.');
  });

  it('muestra «No encontramos este equipo» si no existe', async () => {
    await t.harness.navigateByUrl('/climasur/equipos/otro/editar');
    await t.tick();
    t.http
      .expectOne('/api/v1/equipment/otro')
      .flush(null, { status: 404, statusText: 'Not Found' });
    await t.settle();
    expect(t.el().textContent).toContain('No encontramos este equipo');
  });
});
