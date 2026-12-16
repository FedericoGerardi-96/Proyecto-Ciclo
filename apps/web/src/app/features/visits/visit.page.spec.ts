import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { type BusinessTestBed, button, OtherPage, setUpBusiness } from '../business/test-helpers';
import { NOW, visit } from './test-data';
import { VisitPage } from './visit.page';

const URL = '/api/v1/my-visits/v1';

describe('VisitPage', () => {
  let t: BusinessTestBed;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    t = await setUpBusiness({
      'visitas/:visitId': VisitPage,
      'visitas/:visitId/trabajo': OtherPage,
    });
  });

  afterEach(() => {
    t.done();
    vi.useRealTimers();
  });

  const open = async (body = visit()) => {
    await t.harness.navigateByUrl('/climasur/visitas/v1');
    await t.tick();
    t.http.expectOne(URL).flush(body);
    await t.settle();
  };

  it('muestra cómo llegar, qué hacer, el equipo y su historial', async () => {
    await open(
      visit({
        equipmentHistory: [
          {
            id: 'h1',
            number: 1,
            serviceType: 'PREVENTIVE_MAINTENANCE',
            scheduledDate: '2026-11-27',
            assignee: { id: 'm-diego', displayName: 'Diego Ruiz' },
            resultSummary: 'Limpieza completa de filtros.',
            completedAt: '2026-11-27T13:40:00.000Z',
          },
        ],
      }),
    );
    const text = t.el().textContent!;
    expect(text).toContain('#0005');
    expect(text).toContain('Hoy, 9 a 11 h');
    expect(text).toContain('Av. Mitre 845');
    expect(text).toContain('Abren a las 6.');
    expect(text).toContain('María Gómez · +54 11 5555-0122');
    expect(text).toContain('Qué hay que hacer · Reparación');
    expect(text).toContain('Piso techo Carrier');
    expect(text).toContain('DEMO-CAR-0003');
    expect(text).toContain('Mantenimiento preventivo · Diego Ruiz');
    expect(text).toContain('Limpieza completa de filtros.');
    expect(button(t.el(), 'Empezar visita')).toBeTruthy();
  });

  it('empezar manda la transición con la versión y abre el trabajo', async () => {
    await open();
    button(t.el(), 'Empezar visita').click();
    await t.tick();
    const req = t.http.expectOne(`${URL}/transitions`);
    expect(req.request.body).toEqual({ version: 3, to: 'IN_PROGRESS' });
    req.flush(visit({ status: 'IN_PROGRESS', version: 4 }));
    await t.settle();
    expect(TestBed.inject(Router).url).toBe('/climasur/visitas/v1/trabajo');
  });

  it('sin conexión al empezar avisa y deja reintentar', async () => {
    await open();
    button(t.el(), 'Empezar visita').click();
    await t.tick();
    t.http.expectOne(`${URL}/transitions`).error(new ProgressEvent('error'));
    await t.settle();
    expect(t.el().querySelector('[role="alert"]')!.textContent).toContain('no hay conexión');
    expect(TestBed.inject(Router).url).toBe('/climasur/visitas/v1');
    expect(button(t.el(), 'Empezar visita')).toBeTruthy();
  });

  it('en pausa muestra el motivo y ofrece retomar', async () => {
    await open(
      visit({
        status: 'ON_HOLD',
        statusReason: 'Falta un repuesto: capacitor.',
        statusChangedAt: '2026-12-12T12:20:00.000Z',
      }),
    );
    const text = t.el().textContent!;
    expect(text).toContain('En pausa desde ayer, 9:20');
    expect(text).toContain('Falta un repuesto: capacitor.');
    expect(button(t.el(), 'Retomar visita')).toBeTruthy();
  });

  it('una visita reasignada o ajena dice que ya no es tuya', async () => {
    await t.harness.navigateByUrl('/climasur/visitas/v1');
    await t.tick();
    t.http
      .expectOne(URL)
      .flush(
        { error: { code: 'WORK_ORDER_NOT_FOUND', message: 'No existe' } },
        { status: 404, statusText: 'Not Found' },
      );
    await t.settle();
    expect(t.el().textContent).toContain('Esta visita ya no es tuya');
  });
});
