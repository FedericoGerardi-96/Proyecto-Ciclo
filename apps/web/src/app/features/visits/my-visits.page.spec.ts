import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { type BusinessTestBed, button, setUpBusiness } from '../business/test-helpers';
import { page } from '../work-orders/test-data';
import { MyVisitsPage } from './my-visits.page';
import { NOW, TODAY, visitSummary } from './test-data';
import type { VisitSummary } from './visits';

const LIST = '/api/v1/my-visits';
const HISTORY = '/api/v1/my-visits/history?pageSize=20';

describe('MyVisitsPage', () => {
  let t: BusinessTestBed;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    t = await setUpBusiness({ visitas: MyVisitsPage });
  });

  afterEach(() => {
    t.done();
    vi.useRealTimers();
  });

  const open = async (
    items: VisitSummary[],
    closed: VisitSummary[] = [],
    url = '/climasur/visitas',
  ) => {
    await t.harness.navigateByUrl(url);
    await t.tick();
    t.http.expectOne(LIST).flush({ today: TODAY, items });
    t.http.expectOne(HISTORY).flush(page(closed));
    await t.settle();
  };

  const sections = () =>
    [...t.el().querySelectorAll('section')].map((s) => s.querySelector('h2')!.textContent!.trim());

  it('muestra la visita en curso, la próxima destacada y el resto agrupado', async () => {
    await open([
      visitSummary({
        id: 'w',
        number: 3,
        status: 'IN_PROGRESS',
        checklistProgress: { done: 2, total: 6, requiredPending: 3 },
      }),
      visitSummary({
        id: 'n',
        number: 6,
        windowStart: '14:00',
        windowEnd: '16:00',
        priority: 'URGENT',
      }),
      visitSummary({ id: 'l', number: 7, windowStart: '16:00', windowEnd: '18:00' }),
      visitSummary({
        id: 'p',
        number: 2,
        status: 'ON_HOLD',
        scheduledDate: '2026-12-11',
        statusReason: 'Falta repuesto: capacitor.',
      }),
    ]);
    const text = t.el().textContent!;
    expect(text).toContain('Hoy (3)');
    expect(sections()).toEqual([
      'Ahora',
      'Próxima visita',
      'Más tarde',
      'Pendientes de días anteriores',
    ]);
    expect(text).toContain('2 de 6 pasos');
    expect(text).toContain('14 a 16 h');
    expect(text).toContain('Urgente');
    expect(text).toContain('Falta repuesto: capacitor.');
    const links = [...t.el().querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toContain('/climasur/visitas/w/trabajo');
    expect(links).toContain('/climasur/visitas/n');
    expect(links).toContain(
      'https://www.google.com/maps/search/?api=1&query=Av.%20Mitre%20845%2C%20Avellaneda%2C%20Buenos%20Aires%2C%20Argentina',
    );
    expect(links).toContain('tel:+541155550122');
  });

  it('sin visitas para hoy: celebra las terminadas y muestra la siguiente', async () => {
    await open(
      [visitSummary({ id: 't', scheduledDate: '2026-12-14' })],
      [visitSummary({ id: 'd', status: 'COMPLETED', completedAt: '2026-12-13T14:00:00.000Z' })],
    );
    const text = t.el().textContent!;
    expect(text).toContain('Terminaste las visitas de hoy');
    expect(text).toContain('Hiciste 1 visita. Todo quedó guardado.');
    expect(sections()).toEqual(['Tu próxima visita', 'Terminadas hoy']);
  });

  it('Próximas agrupa por día y la pestaña queda en la URL', async () => {
    await open([
      visitSummary({ id: 'a', scheduledDate: '2026-12-14' }),
      visitSummary({ id: 'b', scheduledDate: '2026-12-17' }),
    ]);
    button(t.el(), 'Próximas').click();
    await t.settle();
    expect(TestBed.inject(Router).url).toBe('/climasur/visitas?vista=proximas');
    expect(sections()).toEqual(['Mañana, lunes 14 de diciembre', 'Jueves 17 de diciembre']);
    expect(t.el().querySelector('[aria-selected="true"]')!.textContent).toContain('Próximas');
  });

  it('si no carga, ofrece reintentar', async () => {
    await t.harness.navigateByUrl('/climasur/visitas');
    await t.tick();
    t.http.expectOne(LIST).error(new ProgressEvent('error'));
    t.http.expectOne(HISTORY).flush(page([]));
    await t.settle();
    expect(t.el().textContent).toContain('No pudimos cargar tus visitas');

    button(t.el(), 'Reintentar').click();
    await t.tick();
    t.http.expectOne(LIST).flush({ today: TODAY, items: [] });
    t.http.expectOne(HISTORY).flush(page([]));
    await t.settle();
    expect(t.el().textContent).toContain('No tenés visitas para hoy');
  });
});
