import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  type BusinessTestBed,
  button,
  choose,
  OtherPage,
  setUpBusiness,
  type,
} from '../business/test-helpers';
import { FlashService } from '../shell/flash.service';
import { NOW, step, STEPS, TODAY, visitSummary, working } from './test-data';
import { VisitWorkPage } from './visit-work.page';
import type { Visit } from './visits';

const URL = '/api/v1/my-visits/v1';
const notFound = () =>
  [
    { error: { code: 'WORK_ORDER_NOT_FOUND', message: 'No existe' } },
    { status: 404, statusText: 'Not Found' },
  ] as const;

describe('VisitWorkPage', () => {
  let t: BusinessTestBed;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    t = await setUpBusiness({
      'visitas/:visitId/trabajo': VisitWorkPage,
      'visitas/:visitId': OtherPage,
      visitas: OtherPage,
    });
  });

  afterEach(() => {
    t.done();
    vi.useRealTimers();
  });

  const open = async (body: Visit = working()) => {
    await t.harness.navigateByUrl('/climasur/visitas/v1/trabajo');
    await t.tick();
    t.http.expectOne(URL).flush(body);
    await t.settle();
  };

  const checkbox = (id: string) => t.el().querySelector<HTMLInputElement>(`#paso-${id}`)!;
  const stepItem = (id: string) => checkbox(id).closest('li')!;
  const sheet = () => t.el().querySelector<HTMLElement>('[role="dialog"]');
  const blur = (selector: string) =>
    t.el().querySelector(selector)!.dispatchEvent(new Event('blur'));

  it('un paso se ve marcado recién cuando se guardó', async () => {
    await open();
    expect(t.el().textContent).toContain('0 de 3');

    checkbox('c1').click();
    await t.tick();
    expect(checkbox('c1').checked).toBe(false);
    expect(stepItem('c1').textContent).toContain('Guardando…');
    const req = t.http.expectOne(`${URL}/checklist/c1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ done: true });
    req.flush(step({ id: 'c1', done: true }));
    await t.settle();

    expect(checkbox('c1').checked).toBe(true);
    expect(stepItem('c1').textContent).toContain('Guardado');
    expect(t.el().textContent).toContain('1 de 3');
  });

  it('si un paso no se guarda, queda como estaba y se puede reintentar', async () => {
    await open();
    checkbox('c2').click();
    await t.tick();
    t.http.expectOne(`${URL}/checklist/c2`).error(new ProgressEvent('error'));
    await t.settle();
    expect(checkbox('c2').checked).toBe(false);
    expect(stepItem('c2').textContent).toContain('No se guardó');

    button(stepItem('c2'), 'Reintentar').click();
    await t.tick();
    const retry = t.http.expectOne(`${URL}/checklist/c2`);
    expect(retry.request.body).toEqual({ done: true });
    retry.flush(step({ id: 'c2', done: true }));
    await t.settle();
    expect(checkbox('c2').checked).toBe(true);
  });

  it('el resultado se guarda al salir del campo', async () => {
    await open();
    type(t.el(), '#t-texto', 'Destapé el desagüe.');
    await t.settle();
    expect(t.el().textContent).toContain('Sin guardar');
    blur('#t-texto');
    await t.tick();
    const req = t.http.expectOne(`${URL}/report`);
    expect(req.request.body).toEqual({ resultSummary: 'Destapé el desagüe.' });
    req.flush({ resultSummary: 'Destapé el desagüe.', materials: [] });
    await t.settle();
    expect(t.el().querySelector('#t-res-e')!.textContent).toContain('Guardado');
  });

  it('finalizar sin lo obligatorio lista lo que falta', async () => {
    await open();
    button(t.el(), 'Finalizar visita').click();
    await t.settle();
    expect(sheet()!.textContent).toContain('Faltan 3 cosas para finalizar');
    expect(sheet()!.textContent).toContain('Verificar la falla informada');
    expect(sheet()!.textContent).toContain('Contar qué hiciste');
    expect(sheet()!.textContent).not.toContain('Anotar repuestos');
  });

  it('finaliza: pregunta el equipo, guarda todo y muestra la próxima visita', async () => {
    const done = STEPS.map((s) => (s.required ? { ...s, done: true } : s));
    await open(working({ equipment: null, checklist: done, resultSummary: 'Destapé el desagüe.' }));

    button(t.el(), 'Finalizar visita').click();
    await t.tick();
    t.http
      .expectOne(`${URL}/site-equipment`)
      .flush([
        {
          id: 'e1',
          type: 'FLOOR_CEILING',
          brand: 'Carrier',
          model: null,
          location: 'Salón',
          serialNumber: null,
        },
      ]);
    await t.settle();
    expect(sheet()!.textContent).toContain('¿Qué equipo era?');

    button(sheet()!, 'Continuar').click();
    await t.settle();
    expect(sheet()!.textContent).toContain('Elegí un equipo o «No está en la lista».');

    choose(sheet()!, 'Piso techo Carrier');
    button(sheet()!, 'Continuar').click();
    await t.settle();
    expect(sheet()!.textContent).toContain('Revisá y finalizá');
    expect(sheet()!.textContent).toContain('queda sin hacer 1 opcional');
    expect(sheet()!.textContent).toContain('Próximo mantenimientoSin sugerir');

    choose(sheet()!, '6 meses');
    await t.settle();
    expect(sheet()!.textContent).toContain('Próximo mantenimientoSugerido para el 13 jun 2027');

    button(sheet()!, 'Finalizar visita').click();
    await t.tick();
    const report = t.http.expectOne(`${URL}/report`);
    expect(report.request.body).toEqual({ resultSummary: 'Destapé el desagüe.', materials: [] });
    report.flush({ resultSummary: 'Destapé el desagüe.', materials: [] });
    await t.tick();
    const link = t.http.expectOne(`${URL}/equipment`);
    expect(link.request.body).toEqual({ version: 4, equipmentId: 'e1' });
    link.flush(working({ version: 5, checklist: done }));
    await t.tick();
    const close = t.http.expectOne(`${URL}/transitions`);
    expect(close.request.body).toEqual({
      version: 5,
      to: 'COMPLETED',
      nextMaintenance: { intervalMonths: 6 },
    });
    close.flush(working({ status: 'COMPLETED', version: 6 }));
    await t.tick();
    t.http.expectOne('/api/v1/my-visits').flush({
      today: TODAY,
      items: [visitSummary({ id: 'v2', number: 6, windowStart: '14:00', windowEnd: '16:00' })],
    });
    await t.settle();

    expect(sheet()).toBeNull();
    const text = t.el().textContent!;
    expect(text).toContain('Visita finalizada');
    expect(text).toContain('Ya quedó en el historial del equipo.');
    expect(text).toContain('Hoy, 14 a 16 h');
    expect(text).toContain('Ver la próxima visita');
  });

  it('si se corta la conexión al finalizar, el texto queda y se puede reintentar', async () => {
    const done = STEPS.map((s) => ({ ...s, done: true }));
    await open(working({ checklist: done, resultSummary: 'Listo.' }));
    button(t.el(), 'Finalizar visita').click();
    await t.settle();
    button(sheet()!, 'Finalizar visita').click();
    await t.tick();
    t.http.expectOne(`${URL}/report`).error(new ProgressEvent('error'));
    await t.settle();
    expect(sheet()!.textContent).toContain('No se guardó. Tu texto sigue acá.');
    expect(button(sheet()!, 'Reintentar')).toBeTruthy();
    expect(t.el().textContent).not.toContain('Visita finalizada');
  });

  it('pausar pide el motivo y lo manda armado', async () => {
    await open();
    button(t.el(), 'Pausar').click();
    await t.settle();
    button(sheet()!, 'Pausar visita').click();
    await t.settle();
    expect(sheet()!.textContent).toContain('Elegí un motivo.');

    choose(sheet()!, 'Falta un repuesto');
    type(sheet()!, '#h-txt', 'el capacitor de marcha');
    button(sheet()!, 'Pausar visita').click();
    await t.tick();
    t.http.expectOne(`${URL}/report`).flush({ resultSummary: null, materials: [] });
    await t.tick();
    const req = t.http.expectOne(`${URL}/transitions`);
    expect(req.request.body).toEqual({
      version: 4,
      to: 'ON_HOLD',
      reason: 'Falta un repuesto: el capacitor de marcha',
    });
    req.flush(working({ status: 'ON_HOLD', version: 5 }));
    await t.settle();
    expect(TestBed.inject(Router).url).toBe('/climasur/visitas');
    expect(TestBed.inject(FlashService).message()).toBe(
      'Visita en pausa. La oficina ya ve el motivo.',
    );
  });

  it('si la oficina reasignó la visita, lo dice y conserva lo que no se guardó', async () => {
    await open();
    type(t.el(), '#t-texto', 'Lo destapé y limpié la bandeja.');
    blur('#t-texto');
    await t.tick();
    t.http.expectOne(`${URL}/report`).flush(...notFound());
    await t.tick();
    t.http.expectOne(URL).flush(...notFound());
    await t.settle();

    const text = t.el().textContent!;
    expect(text).toContain('Esta visita ya no es tuya');
    expect(text).toContain('Lo que escribiste y no llegó a guardarse');
    expect(text).toContain('Lo destapé y limpié la bandeja.');
  });
});
