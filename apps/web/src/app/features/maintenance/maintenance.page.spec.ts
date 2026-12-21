import type { TestRequest } from '@angular/common/http/testing';
import {
  type BusinessTestBed,
  button,
  choose,
  setUpBusiness,
  type,
} from '../business/test-helpers';
import { MEMBERS, summary } from '../work-orders/test-data';
import { MaintenancePage } from './maintenance.page';
import { bghPlan, group, list, NOW, surreyPlan } from './test-data';

const LIST = '/api/v1/maintenance-plans';

describe('MaintenancePage', () => {
  let t: BusinessTestBed;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    t = await setUpBusiness({ mantenimientos: MaintenancePage });
  });

  afterEach(() => {
    t.done();
    vi.useRealTimers();
  });

  const listRequest = (): TestRequest => t.http.expectOne((r) => r.url === LIST);
  const members = () =>
    t.http.match('/api/v1/tenants/current/members').forEach((r) => r.flush(MEMBERS));

  const open = async (url = '/climasur/mantenimientos', body = list()) => {
    await t.harness.navigateByUrl(url);
    await t.tick();
    members();
    const req = listRequest();
    req.flush(body);
    await t.settle();
    return req;
  };

  const sheet = () => t.el().querySelector<HTMLElement>('[role="dialog"]');

  /** Abre la hoja de la sede s1 y responde con su grupo. */
  const loadGroup = async (body = group()) => {
    await t.tick();
    t.http.expectOne(`${LIST}/sites/s1`).flush({ group: body });
    await t.settle();
  };

  it('lista los clientes para contactar con sus equipos y lo que se puede ofrecer', async () => {
    const req = await open();
    expect(req.request.params.get('view')).toBe('TO_CONTACT');
    expect(req.request.params.get('pageSize')).toBe('20');

    const text = t.el().textContent!;
    expect(text).toContain('Mantenimientos');
    const tabs = [...t.el().querySelectorAll('[role="tab"]')].map((x) =>
      x.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(tabs).toEqual(['Para contactar 1', 'Más adelante 1', 'Confirmados 0', 'Descartados 0']);
    expect(text).toContain('1 cliente · 1 equipo');
    expect(text).toContain('Juan Pérez');
    expect(text).toContain('Casa · Av. Cabildo 2150, 4° B, CABA');
    expect(text).toContain('+54 11 5555-0111');
    expect(text).toContain('Sin contactos todavía');
    expect(text).toContain('Sugerido para el 22 dic');
    expect(text).toContain('En 5 días');
    expect(text).toContain('Sin contactar');
    expect(text).toContain('También podés ofrecer:');
    expect(text).toContain('BGH Silent Air, living (sugerido para el 27 may 2027)');
  });

  it('filtra por vencimiento y busca, y lo deja en la URL', async () => {
    await open();
    const select = t.el().querySelector<HTMLSelectElement>('#m-fv')!;
    select.value = 'vencidos';
    select.dispatchEvent(new Event('change'));
    await t.tick();
    const req = listRequest();
    expect(req.request.params.get('timing')).toBe('OVERDUE');
    req.flush(list({ items: [], total: 0, plansTotal: 0 }));
    await t.settle();

    expect(t.el().textContent).toContain('No encontramos mantenimientos así');
    button(t.el(), 'Limpiar búsqueda y filtro').click();
    await t.tick();
    expect(listRequest().request.params.has('timing')).toBe(false);
  });

  it('sin ninguno sugerido, explica de dónde salen', async () => {
    await open(
      '/climasur/mantenimientos',
      list({
        counts: { toContact: 0, toContactOverdue: 0, later: 0, confirmed: 0, dismissed: 0 },
        items: [],
        total: 0,
        plansTotal: 0,
      }),
    );
    expect(t.el().textContent).toContain('Todavía no hay mantenimientos sugeridos');
    expect(t.el().querySelector('[role="search"]')).toBeNull();
  });

  it('con la pestaña vacía, dice cuál es el próximo y cómo llegar', async () => {
    await open(
      '/climasur/mantenimientos',
      list({
        counts: { toContact: 0, toContactOverdue: 0, later: 1, confirmed: 0, dismissed: 0 },
        items: [],
        total: 0,
        plansTotal: 0,
        nextLater: {
          dueOn: '2027-05-27',
          customerName: 'Juan Pérez',
          equipment: bghPlan.equipment,
        },
      }),
    );
    const text = t.el().textContent!;
    expect(text).toContain('Ningún mantenimiento vence en los próximos 30 días');
    expect(text).toContain('El próximo es Split BGH Silent Air de Juan Pérez, el 27 may 2027.');

    button(t.el(), 'Ver más adelante').click();
    await t.tick();
    expect(listRequest().request.params.get('view')).toBe('LATER');
  });

  it('cada pestaña de solo lectura tiene su estado vacío', async () => {
    const empty = list({ items: [], total: 0, plansTotal: 0 });
    await open('/climasur/mantenimientos?vista=confirmados', empty);
    expect(t.el().textContent).toContain('Todavía no hay confirmados');

    await open('/climasur/mantenimientos?vista=descartados', empty);
    expect(t.el().textContent).toContain('No descartaste ninguno');

    await open('/climasur/mantenimientos?vista=adelante', empty);
    expect(t.el().textContent).toContain('Nada más adelante');
  });

  it('contacta por WhatsApp y después anota qué contestó', async () => {
    await open();
    button(t.el(), 'Contactar').click();
    await loadGroup();

    const s = sheet()!;
    expect(s.textContent).toContain('Contactar a Juan Pérez');
    expect(s.textContent).toContain('Juan Pérez · +54 11 5555-0111');
    // Lo que vence ya está elegido; lo que se ofrece, no.
    expect(s.querySelector<HTMLInputElement>('#eq-p1')!.checked).toBe(true);
    expect(s.querySelector<HTMLInputElement>('#eq-p2')!.checked).toBe(false);
    const message = s.querySelector<HTMLTextAreaElement>('#m-msg')!.value;
    expect(message).toContain('Hola Juan');
    expect(message).toContain('ClimaSur');

    const wa = [...s.querySelectorAll<HTMLAnchorElement>('a')].find((a) =>
      a.textContent!.includes('Abrir WhatsApp'),
    )!;
    expect(wa.href.startsWith('https://wa.me/541155550111?text=')).toBe(true);
    expect(wa.target).toBe('_blank');
    wa.addEventListener('click', (e) => e.preventDefault());
    wa.click();
    await t.settle();

    expect(sheet()!.textContent).toContain('¿Cómo te fue con Juan?');
    button(sheet()!, 'Guardar contacto').click();
    await t.settle();
    expect(sheet()!.textContent).toContain('Elegí qué te contestó.');

    choose(sheet()!, 'Volver a llamar');
    type(sheet()!, '#m-nota', 'Llamar después de las 18.');
    button(sheet()!, 'Guardar contacto').click();
    await t.tick();
    const save = t.http.expectOne(`${LIST}/contacts`);
    expect(save.request.body).toEqual({
      plans: [{ id: 'p1', version: 1 }],
      outcome: 'CALL_BACK',
      channel: 'WHATSAPP',
      note: 'Llamar después de las 18.',
    });
    save.flush({ plans: [] }, { status: 201, statusText: 'Created' });
    await t.tick();
    listRequest().flush(list());
    await t.settle();

    expect(sheet()).toBeNull();
    expect(t.el().textContent).toContain('Contacto registrado: Juan Pérez · Volver a llamar.');
  });

  it('si cierra después de abrir WhatsApp sin anotar, avisa y deja retomarlo', async () => {
    await open();
    button(t.el(), 'Contactar').click();
    await loadGroup();
    const wa = [...sheet()!.querySelectorAll<HTMLAnchorElement>('a')].find((a) =>
      a.textContent!.includes('Abrir WhatsApp'),
    )!;
    wa.addEventListener('click', (e) => e.preventDefault());
    wa.click();
    await t.settle();
    button(sheet()!, 'Cerrar sin registrar').click();
    await t.settle();

    expect(sheet()).toBeNull();
    expect(t.el().textContent).toContain('No registramos nada del contacto con Juan Pérez.');
    button(t.el(), 'Anotar qué pasó').click();
    await loadGroup();
    expect(sheet()!.textContent).toContain('¿Cómo te fue con Juan?');
  });

  it('confirma y crea la visita, una orden por equipo', async () => {
    await open();
    t.el().querySelector<HTMLButtonElement>('[aria-controls="mg-s1"]')!.click();
    await t.settle();
    button(t.el(), 'Confirmar y crear la visita').click();
    await loadGroup();

    const s = sheet()!;
    expect(s.textContent).toContain('Crear la visita');
    expect(s.textContent).toContain('Se va a crear 1 orden de mantenimiento preventivo');
    expect(s.textContent).toContain('Split Surrey, dormitorio principal');
    button(s, 'Crear sin agendar').click();
    await t.tick();

    const req = t.http.expectOne(`${LIST}/confirm`);
    expect(req.request.body).toEqual({
      plans: [{ id: 'p1', version: 1 }],
      description: 'Mantenimiento preventivo sugerido.',
      scheduledDate: null,
      windowStart: null,
      windowEnd: null,
      assigneeId: null,
    });
    req.flush(
      {
        plans: [],
        workOrders: [
          summary({ id: 'o12', number: 12, status: 'DRAFT', scheduledDate: null, assignee: null }),
        ],
      },
      { status: 201, statusText: 'Created' },
    );
    await t.tick();
    listRequest().flush(list());
    await t.settle();

    const done = sheet()!.textContent!;
    expect(done).toContain('Juan confirmó');
    expect(done).toContain('#0012');
    expect(done).toContain('Sin fecha ni técnico: la agendás desde la orden.');
    const link = [...sheet()!.querySelectorAll<HTMLAnchorElement>('a')].find((a) =>
      a.textContent!.includes('Ver la orden'),
    );
    expect(link?.getAttribute('href')).toBe('/climasur/ordenes/o12');
  });

  it('si otra persona ya lo resolvió, no guarda y conserva lo escrito', async () => {
    await open();
    const more = t.el().querySelector<HTMLButtonElement>('#mp-p1')!;
    more.click();
    await t.settle();
    button(t.el(), 'Descartar').click();
    await loadGroup();

    expect(sheet()!.textContent).toContain('Descartar el mantenimiento');
    choose(sheet()!, 'Otro');
    button(sheet()!, 'Descartar').click();
    await t.settle();
    expect(sheet()!.textContent).toContain('Contá por qué lo descartás.');

    type(sheet()!, '#m-mot2-t', 'Se mudó.');
    button(sheet()!, 'Descartar').click();
    await t.tick();
    const req = t.http.expectOne(`${LIST}/dismiss`);
    expect(req.request.body).toEqual({ plans: [{ id: 'p1', version: 1 }], reason: 'Se mudó.' });
    req.flush(
      { error: { code: 'MAINTENANCE_PLAN_CLOSED', message: 'Ya está cerrado' } },
      { status: 409, statusText: 'Conflict' },
    );
    await t.tick();
    listRequest().flush(list());
    t.http.expectOne(`${LIST}/sites/s1`).flush({
      group: group({ plans: [{ ...surreyPlan, status: 'CONFIRMED' }], offer: [bghPlan] }),
    });
    await t.settle();

    const text = sheet()!.textContent!;
    expect(text).toContain('Otra persona ya lo resolvió');
    expect(text).toContain('Tu nota, sin guardar');
    expect(text).toContain('Se mudó.');
  });

  it('cambia la fecha sugerida desde la ficha del equipo', async () => {
    await t.harness.navigateByUrl('/climasur/mantenimientos?sede=s1&hoja=fecha&plan=p1');
    await t.tick();
    members();
    listRequest().flush(list());
    await loadGroup();

    expect(sheet()!.textContent).toContain('Cambiar la fecha sugerida');
    expect(sheet()!.textContent).toContain('Ahora: sugerido para el 22 dic');
    choose(sheet()!, 'En 3 meses');
    await t.settle();
    expect(sheet()!.textContent).toContain('Queda sugerido para el 17 mar 2027.');
    button(sheet()!, 'Guardar fecha').click();
    await t.tick();
    const req = t.http.expectOne(`${LIST}/p1`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ version: 1, dueOn: '2027-03-17' });
    req.flush({});
    await t.tick();
    listRequest().flush(list());
    await t.settle();
    expect(t.el().textContent).toContain('Listo: Split Surrey sugerido para el 17 mar 2027.');
  });
});
