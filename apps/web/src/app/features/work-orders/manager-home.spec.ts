import type { TestRequest } from '@angular/common/http/testing';
import { type BusinessTestBed, setUpBusiness } from '../business/test-helpers';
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
      drafts: find((p) => p.get('status') === 'DRAFT'),
      count: all.length,
    };
  };

  it('muestra lo que necesita atención, las visitas de hoy y las órdenes sin agendar', async () => {
    await t.harness.navigateByUrl('/climasur/inicio');
    await t.tick();
    const r = requests();
    expect(r.count).toBe(5);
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
    r.drafts.flush(
      page(
        [summary({ id: 'o9', number: 9, status: 'DRAFT', scheduledDate: null, assignee: null })],
        4,
      ),
    );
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
    expect(text).toContain('Sin agendar (4)');

    const links = [...t.el().querySelectorAll<HTMLAnchorElement>('a')].map((a) =>
      a.getAttribute('href'),
    );
    expect(links).toContain('/climasur/ordenes/o4?accion=aprobo');
    expect(links).toContain('/climasur/ordenes/o6?accion=agendar');
  });

  it('sin órdenes todavía, muestra los primeros pasos', async () => {
    await t.harness.navigateByUrl('/climasur/inicio');
    await t.tick();
    const r = requests();
    for (const req of [r.any, r.overdue, r.stopped, r.today, r.drafts]) req.flush(page([]));
    await t.tick();
    t.http
      .expectOne((req) => req.url === '/api/v1/customers')
      .flush({ items: [], page: 1, pageSize: 1, total: 0 });
    await t.settle();

    expect(t.el().textContent).not.toContain('Necesitan atención');
    expect(t.el().textContent).toContain('Próximos pasos');
    expect(t.el().textContent).toContain('Cargá un cliente');
  });
});
