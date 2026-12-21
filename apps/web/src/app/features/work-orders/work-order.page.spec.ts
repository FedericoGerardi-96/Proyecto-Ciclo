import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  type BusinessTestBed,
  button,
  choose,
  setUpBusiness,
  type,
} from '../business/test-helpers';
import { FlashService } from '../shell/flash.service';
import { MEMBERS, NOW, order, page } from './test-data';
import { WorkOrderPage } from './work-order.page';
import type { WorkOrder } from './work-orders';

const URL = '/api/v1/work-orders/o1';

const inProgress = (over: Partial<WorkOrder> = {}) =>
  order({
    status: 'IN_PROGRESS',
    version: 4,
    allowedTransitions: [
      { to: 'ON_HOLD', requiresReason: true },
      { to: 'WAITING_APPROVAL', requiresReason: true },
      { to: 'COMPLETED', requiresReason: false },
      { to: 'CANCELLED', requiresReason: true },
    ],
    ...over,
  });

describe('WorkOrderPage', () => {
  let t: BusinessTestBed;
  let router: Router;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    t = await setUpBusiness({ 'ordenes/:orderId': WorkOrderPage });
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    t.done();
    vi.useRealTimers();
  });

  const open = async (o: WorkOrder, url = '/climasur/ordenes/o1') => {
    await t.harness.navigateByUrl(url);
    await t.tick();
    t.http.expectOne('/api/v1/tenants/current/members').flush(MEMBERS);
    t.http.expectOne(URL).flush(o);
    await t.settle();
  };

  const dialog = () => t.el().querySelector<HTMLElement>('[role="dialog"]');

  it('muestra el trabajo, la visita y el historial', async () => {
    await open(order());
    const text = t.el().textContent!;
    expect(text).toContain('#0007');
    expect(text).toContain('Reparación · Juan Pérez');
    expect(text).toContain('Hoy');
    expect(text).toContain('9 a 11 h');
    expect(text).toContain('Diego Ruiz');
    expect(text).toContain('Creó y agendó la orden');
    // Agendada: la acción visible es reprogramar; el resto, en «Más».
    expect(button(t.el(), 'Reprogramar o reasignar')).toBeTruthy();
  });

  it('pide el motivo para pausar y manda la transición con la versión', async () => {
    await open(inProgress());
    button(t.el(), 'Pausar').click();
    await t.settle();
    expect(dialog()!.textContent).toContain('Pausar la visita');

    button(dialog()!, 'Pausar visita').click();
    await t.settle();
    expect(dialog()!.textContent).toContain('Escribí el motivo.');

    type(dialog()!, '#dg-m', 'Falta un repuesto.');
    button(dialog()!, 'Pausar visita').click();
    await t.tick();
    const req = t.http.expectOne(`${URL}/transitions`);
    expect(req.request.body).toEqual({ version: 4, to: 'ON_HOLD', reason: 'Falta un repuesto.' });
    req.flush(inProgress({ status: 'ON_HOLD', statusReason: 'Falta un repuesto.', version: 5 }));
    await t.settle();

    expect(dialog()).toBeNull();
    expect(t.el().textContent).toContain('En pausa');
  });

  it('si otra persona la cambió, avisa quién y permite guardar lo propio igual', async () => {
    await open(inProgress());
    button(t.el(), 'Pausar').click();
    await t.settle();
    type(dialog()!, '#dg-m', 'Falta gas.');
    button(dialog()!, 'Pausar visita').click();
    await t.tick();
    t.http
      .expectOne(`${URL}/transitions`)
      .flush(
        { error: { code: 'WORK_ORDER_CHANGED', message: 'Cambió' } },
        { status: 409, statusText: 'Conflict' },
      );
    await t.tick();
    const fresh = inProgress({
      version: 5,
      events: [
        ...order().events,
        {
          id: 'ev2',
          kind: 'STATUS_CHANGED',
          fromStatus: 'SCHEDULED',
          toStatus: 'IN_PROGRESS',
          reason: null,
          changes: null,
          actor: { id: 'm-diego', displayName: 'Diego Ruiz' },
          createdAt: '2026-12-13T14:40:00.000Z',
        },
      ],
    });
    t.http.expectOne(URL).flush(fresh);
    await t.settle();

    expect(dialog()!.textContent).toContain('Otra persona cambió esta orden');
    expect(dialog()!.textContent).toContain('Diego Ruiz la cambió hoy, 11:40');

    button(dialog()!, 'Guardar lo mío igual').click();
    await t.tick();
    const retry = t.http.expectOne(`${URL}/transitions`);
    expect(retry.request.body).toEqual({ version: 5, to: 'ON_HOLD', reason: 'Falta gas.' });
    retry.flush(inProgress({ status: 'ON_HOLD', version: 6 }));
    await t.settle();
    expect(dialog()).toBeNull();
  });

  it('sin conexión no pierde lo escrito y ofrece reintentar', async () => {
    await open(inProgress());
    button(t.el(), 'Pausar').click();
    await t.settle();
    type(dialog()!, '#dg-m', 'Llueve.');
    button(dialog()!, 'Pausar visita').click();
    await t.tick();
    t.http.expectOne(`${URL}/transitions`).error(new ProgressEvent('error'));
    await t.settle();

    expect(dialog()!.textContent).toContain('No se guardó. Lo que escribiste sigue acá.');
    expect(dialog()!.querySelector<HTMLTextAreaElement>('#dg-m')!.value).toBe('Llueve.');
    expect(button(dialog()!, 'Reintentar')).toBeTruthy();
  });

  it('al finalizar marca los pasos que faltan, guarda el resultado y cierra la orden', async () => {
    await open(
      inProgress({
        checklist: [
          {
            id: 'k1',
            position: 1,
            label: 'Verificar la falla',
            required: true,
            done: false,
            note: null,
            doneBy: null,
            doneAt: null,
          },
          {
            id: 'k2',
            position: 2,
            label: 'Anotar repuestos',
            required: false,
            done: false,
            note: null,
            doneBy: null,
            doneAt: null,
          },
        ],
      }),
    );
    button(t.el(), 'Más').click();
    await t.settle();
    button(t.el(), 'Finalizar').click();
    await t.settle();

    type(dialog()!, '#dg-m', 'Se cambió el capacitor.');
    button(dialog()!, 'Finalizar orden').click();
    await t.settle();
    expect(dialog()!.textContent).toContain('Marcá los pasos obligatorios que se hicieron.');

    const box = [...dialog()!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
    expect(box).toHaveLength(1);
    box[0]!.click();
    button(dialog()!, 'Finalizar orden').click();
    await t.tick();
    const step = t.http.expectOne(`${URL}/checklist/k1`);
    expect(step.request.body).toEqual({ done: true });
    step.flush({});
    await t.tick();
    const report = t.http.expectOne(`${URL}/report`);
    expect(report.request.body).toEqual({ resultSummary: 'Se cambió el capacitor.' });
    report.flush({});
    await t.tick();
    const done = t.http.expectOne(`${URL}/transitions`);
    expect(done.request.body).toEqual({ version: 4, to: 'COMPLETED' });
    done.flush(
      inProgress({
        status: 'COMPLETED',
        allowedTransitions: [],
        resultSummary: 'Se cambió el capacitor.',
      }),
    );
    await t.settle();

    expect(dialog()).toBeNull();
    expect(t.el().textContent).toContain('Finalizada');
    expect(t.el().textContent).toContain('Se cambió el capacitor.');
  });

  it('al finalizar sugiere el próximo mantenimiento y lo manda con la transición', async () => {
    await open(inProgress({ resultSummary: 'Limpieza completa.', nextMaintenance: { id: 'p1', dueOn: '2027-01-10' } }));
    button(t.el(), 'Más').click();
    await t.settle();
    button(t.el(), 'Finalizar').click();
    await t.settle();

    const text = dialog()!.textContent!;
    expect(text).toContain('¿Cuándo conviene volver a revisarlo?');
    expect(text).toContain('Ya tiene uno sugerido para el 10 ene 2027. Si elegís una fecha, reemplaza esa.');

    choose(dialog()!, 'Otra fecha');
    await t.settle();
    button(dialog()!, 'Finalizar orden').click();
    await t.settle();
    expect(dialog()!.textContent).toContain('Elegí la fecha o quitá la sugerencia.');

    const date = dialog()!.querySelector<HTMLInputElement>('input[type="date"]')!;
    date.value = '2027-03-15';
    date.dispatchEvent(new Event('change'));
    await t.settle();
    button(dialog()!, 'Finalizar orden').click();
    await t.tick();
    t.http.expectOne(`${URL}/report`).flush({});
    await t.tick();
    const done = t.http.expectOne(`${URL}/transitions`);
    expect(done.request.body).toEqual({
      version: 4,
      to: 'COMPLETED',
      nextMaintenance: { dueOn: '2027-03-15' },
    });
    done.flush(inProgress({ status: 'COMPLETED', allowedTransitions: [] }));
    await t.settle();

    expect(TestBed.inject(FlashService).message()).toBe(
      'Orden finalizada. Ya está en el historial del equipo. Mantenimiento sugerido para el 15 mar 2027.',
    );
  });

  it('marca la orden que salió de un mantenimiento', async () => {
    await open(inProgress({ fromMaintenancePlan: { id: 'p1', dueOn: '2026-12-10' } }));
    const chip = [...t.el().querySelectorAll<HTMLAnchorElement>('a')].find((a) =>
      a.textContent!.includes('Desde mantenimiento'),
    );
    expect(chip?.getAttribute('href')).toBe('/climasur/equipos/e1');
  });

  it('con ?accion=agendar abre el diálogo al entrar y lo saca de la URL', async () => {
    await open(
      order({
        status: 'DRAFT',
        scheduledDate: null,
        windowStart: null,
        windowEnd: null,
        assignee: null,
        allowedTransitions: [{ to: 'CANCELLED', requiresReason: true }],
      }),
      '/climasur/ordenes/o1?accion=agendar',
    );
    await t.tick();
    expect(dialog()!.textContent).toContain('Agendar la visita');
    expect(router.url).toBe('/climasur/ordenes/o1');

    // Sin fecha ni técnico no se manda nada.
    button(dialog()!, 'Agendar visita').click();
    await t.settle();
    expect(dialog()!.textContent).toContain('Elegí la fecha');
    t.http.expectNone(`${URL}/schedule`);
  });

  it('avisa si la orden no existe', async () => {
    await t.harness.navigateByUrl('/climasur/ordenes/o1');
    await t.tick();
    t.http.expectOne('/api/v1/tenants/current/members').flush(page([]).items);
    t.http
      .expectOne(URL)
      .flush(
        { error: { code: 'WORK_ORDER_NOT_FOUND', message: 'No existe' } },
        { status: 404, statusText: 'Not Found' },
      );
    await t.settle();
    expect(t.el().textContent).toContain('Puede que el link esté incompleto');
  });
});
