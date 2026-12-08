import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import type { EquipmentSummary, Page } from '../business';
import { type BusinessTestBed, button, setUpBusiness } from '../test-helpers';
import { EquipmentListPage } from './equipment-list.page';

const split: EquipmentSummary = {
  id: 'e1',
  type: 'SPLIT',
  brand: 'Surrey',
  model: 'Pria',
  serialNumber: null,
  capacity: { value: 2250, unit: 'FRIGORIAS_H' },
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

const page = (items: EquipmentSummary[]): Page<EquipmentSummary> => ({
  items,
  page: 1,
  pageSize: 20,
  total: items.length,
});

describe('EquipmentListPage', () => {
  let t: BusinessTestBed;
  let router: Router;

  beforeEach(async () => {
    t = await setUpBusiness({ equipos: EquipmentListPage });
    router = TestBed.inject(Router);
  });

  afterEach(() => t.done());

  const expectList = (params: Record<string, string>) =>
    t.http.expectOne(
      (r) =>
        r.url === '/api/v1/equipment' &&
        Object.entries(params).every(([k, v]) => r.params.get(k) === v) &&
        r.params.keys().length === Object.keys(params).length,
    );

  it('lista los equipos con su cliente y sede', async () => {
    await t.harness.navigateByUrl('/climasur/equipos');
    await t.tick();
    expectList({ page: '1', pageSize: '20' }).flush(page([split]));
    await t.settle();

    const text = t.el().textContent!;
    expect(text).toContain('Surrey');
    expect(text).toContain('Juan Pérez');
    expect(text).toContain('Los últimos cargados primero');
  });

  it('filtra por tipo desde la URL e ignora un tipo inválido', async () => {
    await t.harness.navigateByUrl('/climasur/equipos?tipo=SPLIT&q=surrey');
    await t.tick();
    expectList({ page: '1', pageSize: '20', search: 'surrey', type: 'SPLIT' }).flush(page([]));
    await t.settle();

    expect(t.el().textContent).toContain('No encontramos equipos para «surrey» de tipo Split');
    expect(t.el().textContent).toContain('Tipo: Split');

    // «Limpiar todo» saca búsqueda y filtro en una sola navegación.
    button(t.el(), 'Limpiar').click();
    await t.tick();
    expect(router.url).toBe('/climasur/equipos');
    expectList({ page: '1', pageSize: '20' }).flush(page([split]));
    await t.settle();

    // Un tipo inválido equivale a «Todos los tipos»: mismo pedido, no se repite.
    await t.harness.navigateByUrl('/climasur/equipos?tipo=NADA');
    await t.settle();
    expect(t.el().textContent).not.toContain('Filtro activo');
  });

  it('cambia el filtro desde el selector y vuelve a la primera página', async () => {
    await t.harness.navigateByUrl('/climasur/equipos?pagina=2');
    await t.tick();
    expectList({ page: '2', pageSize: '20' }).flush({ ...page([split]), page: 2, total: 21 });
    await t.settle();

    const select = t.el().querySelector<HTMLSelectElement>('#filtro-tipo')!;
    select.value = 'BOILER';
    select.dispatchEvent(new Event('change'));
    await t.tick();
    expect(router.url).toBe('/climasur/equipos?tipo=BOILER');
    expectList({ page: '1', pageSize: '20', type: 'BOILER' }).flush(page([]));
    await t.settle();
  });
});
