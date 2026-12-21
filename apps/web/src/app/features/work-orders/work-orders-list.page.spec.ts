import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { type BusinessTestBed, button, setUpBusiness } from '../business/test-helpers';
import { MEMBERS, NOW, page, summary } from './test-data';
import { WorkOrdersListPage } from './work-orders-list.page';

describe('WorkOrdersListPage', () => {
  let t: BusinessTestBed;
  let router: Router;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    t = await setUpBusiness({ ordenes: WorkOrdersListPage });
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    t.done();
    vi.useRealTimers();
  });

  const expectList = (params: Record<string, string>) =>
    t.http.expectOne(
      (r) =>
        r.url === '/api/v1/work-orders' &&
        Object.entries(params).every(([k, v]) => r.params.get(k) === v) &&
        r.params.keys().length === Object.keys(params).length,
    );

  const open = async (url: string) => {
    await t.harness.navigateByUrl(url);
    await t.tick();
    t.http.expectOne('/api/v1/tenants/current/members').flush(MEMBERS);
  };

  it('lista las órdenes con su estado, cliente y técnico', async () => {
    await open('/climasur/ordenes');
    expectList({ page: '1', pageSize: '20' }).flush(
      page([
        summary(),
        summary({
          id: 'o2',
          number: 6,
          overdue: true,
          priority: 'URGENT',
          scheduledDate: '2026-12-08',
          site: { ...summary().site, customer: { id: 'c2', displayName: 'Panadería La Espiga' } },
        }),
      ]),
    );
    await t.settle();

    const text = t.el().textContent!;
    expect(text).toContain('2 órdenes');
    expect(text).toContain('#0007');
    expect(text).toContain('Agendada');
    expect(text).toContain('Juan Pérez');
    expect(text).toContain('Diego Ruiz');
    // Atrasada reemplaza al estado; la prioridad urgente se marca aparte.
    expect(text).toContain('Atrasada');
    expect(text).toContain('Urgente');
  });

  it('traduce los filtros de la URL a la API y los limpia de una vez', async () => {
    await open('/climasur/ordenes?estado=atrasadas&tecnico=m-diego&fecha=7&q=%2342');
    expectList({
      page: '1',
      pageSize: '20',
      search: '#42',
      overdue: 'true',
      assigneeId: 'm-diego',
      dateFrom: '2026-12-13',
      dateTo: '2026-12-19',
    }).flush(page([]));
    await t.settle();

    const text = t.el().textContent!;
    expect(text).toContain('Atrasadas');
    expect(text).toContain('Diego Ruiz');

    button(t.el(), 'Limpiar').click();
    await t.tick();
    expect(router.url).toBe('/climasur/ordenes');
    expectList({ page: '1', pageSize: '20' }).flush(page([]));
    await t.settle();
  });

  it('pide solo las abiertas y vuelve a la primera página al cambiar el estado', async () => {
    await open('/climasur/ordenes?pagina=2');
    expectList({ page: '2', pageSize: '20' }).flush({ ...page([summary()], 21), page: 2 });
    await t.settle();

    const select = t.el().querySelector<HTMLSelectElement>('#filtro-estado')!;
    select.value = 'abiertas';
    select.dispatchEvent(new Event('change'));
    await t.tick();
    expect(router.url).toBe('/climasur/ordenes?estado=abiertas');
    expectList({
      page: '1',
      pageSize: '20',
      status: 'DRAFT,SCHEDULED,IN_PROGRESS,ON_HOLD,WAITING_APPROVAL',
    }).flush(page([]));
    await t.settle();
  });

  it('ofrece el técnico solo entre los miembros activos', async () => {
    await open('/climasur/ordenes');
    expectList({ page: '1', pageSize: '20' }).flush(page([summary()]));
    await t.settle();

    const options = [...t.el().querySelectorAll<HTMLOptionElement>('#filtro-tecnico option')].map(
      (o) => o.textContent!.trim(),
    );
    expect(options).toEqual(['Todos', 'Sin asignar', 'Diego Ruiz', 'Lucía Benítez', 'Ana Pereyra']);
  });
});
