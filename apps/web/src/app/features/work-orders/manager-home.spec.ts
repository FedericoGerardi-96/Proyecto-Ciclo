import type { TestRequest } from '@angular/common/http/testing';
import { type BusinessTestBed, setUpBusiness } from '../business/test-helpers';
import { group, plan } from '../maintenance/test-data';
import { ManagerHome } from './manager-home';
import { NOW, page, summary } from './test-data';

describe('ManagerHome', () => {
  let t: BusinessTestBed;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    t = await setUpBusiness({ inicio: ManagerHome });
  });

  afterEach(() => {
    t.done();
    vi.useRealTimers();
  });

  const dashboard = (over: object = {}) => ({
    today: '2026-12-13',
    weekStart: '2026-12-07',
    counts: {
      visitsToday: 4,
      unassigned: 1,
      inProgress: 0,
      completedThisWeek: 2,
      maintenanceToContact: 3,
      maintenanceOverdue: 1,
    },
    maintenanceGroups: [group({ offer: [] })],
    nextMaintenance: null,
    ...over,
  });

  /** Los cinco pedidos del inicio, cada uno por lo que lo distingue. */
  const requests = () => {
    const all = t.http.match((r) => r.url === '/api/v1/work-orders');
    const find = (test: (p: { get(k: string): string | null }) => boolean): TestRequest =>
      all.find((r) => test(r.request.params))!;
    return {
      any: find((p) => p.get('pageSize') === '1'),
      overdue: find((p) => p.get('overdue') === 'true'),
      stopped: find((p) => p.get('status') === 'WAITING_APPROVAL,ON_HOLD'),
      today: find((p) => p.get('dateFrom') === '2026-12-13' && p.get('dateTo') === '2026-12-13'),
      dashboard: t.http.expectOne('/api/v1/dashboard'),
      count: all.length,
    };
  };

  it('muestra los números, lo que necesita atención, las visitas de hoy y a quién contactar', async () => {
    await t.harness.navigateByUrl('/climasur/inicio');
    await t.tick();
    const r = requests();
    expect(r.count).toBe(4);
    r.any.flush(page([summary()], 9));
    r.overdue.flush(
      page([summary({ id: 'o6', number: 6, overdue: true, scheduledDate: '2026-12-08' })]),
    );
    r.stopped.flush(
      page([
        summary({
          id: 'o4',
          number: 4,
          status: 'WAITING_APPROVAL',
          statusReason: 'Cambiar la plaqueta.',
          scheduledDate: '2026-12-07',
        }),
      ]),
    );
    r.today.flush(page([summary()]));
    r.dashboard.flush(dashboard());
    await t.settle();

    const text = t.el().textContent!;
    expect(text).toContain('Domingo 13 de diciembre');
    expect(text).toContain('Necesitan atención');
    // Primero la atrasada, después la que espera al cliente.
    expect(text.indexOf('#0006')).toBeLessThan(text.indexOf('#0004'));
    expect(text).toContain('Nadie la empezó. Era para mar 8 dic, 9 a 11 h.');
    expect(text).toContain('Cambiar la plaqueta.');
    expect(text).toContain('El cliente aprobó');
    expect(text).toContain('9 a 11 h');

    // Los números, cada uno con su lista filtrada.
    const tiles = [...t.el().querySelectorAll<HTMLAnchorElement>('ul[aria-label="Resumen"] a')];
    const tileText = (a: HTMLAnchorElement) =>
      [...a.querySelectorAll('span')]
        .filter((x) => !x.querySelector('span'))
        .map((x) => x.textContent!.trim())
        .join(' ');
    expect(tiles.map((a) => [tileText(a), a.getAttribute('href')])).toEqual([
      ['4 Visitas de hoy', '/climasur/ordenes/agenda'],
      ['1 Sin asignar', '/climasur/ordenes?tecnico=nadie'],
      ['0 En curso', '/climasur/ordenes?estado=IN_PROGRESS'],
      ['2 Finalizadas esta semana', '/climasur/ordenes?estado=COMPLETED&fecha=semana'],
      ['3 Mantenimientos para contactar 1 vencido', '/climasur/mantenimientos'],
    ]);

    // Para contactar: el cliente, sus equipos y el atajo a la hoja.
    const pc = t.el().querySelector('[aria-labelledby="i-pc"]')!.textContent!;
    expect(pc).toContain('Juan Pérez');
    expect(pc).toContain('Split Surrey, dormitorio principal');
    expect(pc).toContain('Sugerido para el 22 dic');
    expect(pc).toContain('En 5 días');

    const links = [...t.el().querySelectorAll<HTMLAnchorElement>('a')].map((a) =>
      a.getAttribute('href'),
    );
    expect(links).toContain('/climasur/mantenimientos?sede=s1&hoja=contactar');
    expect(links).toContain('/climasur/ordenes/o4?accion=aprobo');
    expect(links).toContain('/climasur/ordenes/o6?accion=agendar');
  });

  it('sin órdenes todavía, muestra los primeros pasos', async () => {
    await t.harness.navigateByUrl('/climasur/inicio');
    await t.tick();
    const r = requests();
    for (const req of [r.any, r.overdue, r.stopped, r.today]) req.flush(page([]));
    r.dashboard.flush(dashboard({ maintenanceGroups: [] }));
    await t.tick();
    t.http
      .expectOne((req) => req.url === '/api/v1/customers')
      .flush({ items: [], page: 1, pageSize: 1, total: 0 });
    await t.settle();

    expect(t.el().textContent).not.toContain('Necesitan atención');
    expect(t.el().textContent).toContain('Próximos pasos');
    expect(t.el().textContent).toContain('Cargá un cliente');
    expect(t.el().textContent).toContain('Ciclo te recuerda cuándo volver');
  });

  it('sin nadie para contactar, dice cuándo vence el próximo', async () => {
    await t.harness.navigateByUrl('/climasur/inicio');
    await t.tick();
    const r = requests();
    r.any.flush(page([summary()], 1));
    for (const req of [r.overdue, r.stopped, r.today]) req.flush(page([]));
    r.dashboard.flush(
      dashboard({
        counts: { ...dashboard().counts, maintenanceToContact: 0, maintenanceOverdue: 0 },
        maintenanceGroups: [],
        nextMaintenance: {
          dueOn: '2027-03-02',
          equipment: plan().equipment,
          customerName: 'Juan Pérez',
        },
      }),
    );
    await t.settle();

    const pc = t.el().querySelector('[aria-labelledby="i-pc"]')!.textContent!;
    expect(pc).toContain('Nadie para contactar por ahora.');
    expect(pc).toContain('El próximo vence el 2 mar 2027: Split Surrey de Juan Pérez.');
  });
});
