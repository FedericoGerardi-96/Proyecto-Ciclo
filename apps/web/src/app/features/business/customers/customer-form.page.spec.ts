import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { FlashService } from '../../shell/flash.service';
import type { Customer } from '../business';
import {
  type BusinessTestBed,
  button,
  choose,
  setUpBusiness,
  submit,
  type,
  validationError,
} from '../test-helpers';
import { CustomerFormPage } from './customer-form.page';

const saved = (over: Partial<Customer> = {}): Customer => ({
  id: 'c9',
  type: 'PERSON',
  displayName: 'María Gómez',
  contactName: null,
  contactPhone: null,
  contactEmail: null,
  notes: null,
  createdAt: '2026-12-01T12:00:00.000Z',
  updatedAt: '2026-12-01T12:00:00.000Z',
  sites: [],
  ...over,
});

describe('CustomerFormPage', () => {
  let t: BusinessTestBed;
  let router: Router;

  beforeEach(async () => {
    t = await setUpBusiness({
      'clientes/nuevo': CustomerFormPage,
      'clientes/:customerId/editar': CustomerFormPage,
    });
    router = TestBed.inject(Router);
  });

  afterEach(() => t.done());

  const open = async (url = '/climasur/clientes/nuevo') => {
    await t.harness.navigateByUrl(url);
    await t.settle();
  };

  it('pide tipo y nombre antes de guardar', async () => {
    await open();
    submit(t.el());
    await t.settle();

    const text = t.el().textContent!;
    expect(text).toContain('Revisá 2 campos para guardar.');
    expect(text).toContain('Elegí si es una persona o un negocio.');
    expect(text).toContain('Ingresá el nombre del cliente.');
    t.http.expectNone('/api/v1/customers');
  });

  it('crea el cliente sin sede si la sede quedó vacía y vuelve a la ficha con aviso', async () => {
    await open();
    choose(t.el(), 'Persona');
    type(t.el(), '#f-name', '  María Gómez ');
    type(t.el(), '#f-phone', '11 4444-5555');
    type(t.el(), '#f-email', 'Maria@Example.com');
    await t.settle();
    submit(t.el());
    await t.tick();

    const req = t.http.expectOne('/api/v1/customers');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      type: 'PERSON',
      displayName: 'María Gómez',
      contactName: null,
      contactPhone: '11 4444-5555',
      contactEmail: 'maria@example.com',
      notes: null,
    });
    req.flush(saved());
    await t.settle();

    expect(router.url).toBe('/climasur/clientes/c9');
    expect(TestBed.inject(FlashService).message()).toBe('Cliente creado.');
  });

  it('valida la primera sede solo si se empezó a cargar, y la manda con el cliente', async () => {
    await open();
    choose(t.el(), 'Negocio');
    await t.settle();
    type(t.el(), '#f-name', 'Panadería La Espiga');
    type(t.el(), '#f-contact', 'Rosa');
    type(t.el(), '#f-sStreet', 'Av. Mitre 1200');
    await t.settle();
    submit(t.el());
    await t.settle();

    expect(t.el().textContent).toContain('Ingresá la localidad de la sede.');
    t.http.expectNone('/api/v1/customers');

    type(t.el(), '#f-sLocality', 'Avellaneda');
    await t.settle();
    submit(t.el());
    await t.tick();

    const req = t.http.expectOne('/api/v1/customers');
    expect(req.request.body).toMatchObject({
      type: 'BUSINESS',
      displayName: 'Panadería La Espiga',
      contactName: 'Rosa',
      site: { streetAddress: 'Av. Mitre 1200', locality: 'Avellaneda', name: null },
    });
    req.flush(saved({ id: 'c10', type: 'BUSINESS' }));
    await t.settle();
    expect(router.url).toBe('/climasur/clientes/c10');
  });

  it('precarga el nombre que venía de la búsqueda', async () => {
    await router.navigateByUrl('/climasur/clientes/nuevo', {
      state: { displayName: 'Juan Perez' },
    });
    await t.settle();
    expect(t.el().querySelector<HTMLInputElement>('#f-name')!.value).toBe('Juan Perez');
  });

  it('edita: carga los datos, manda PATCH y marca los campos que rechaza la API', async () => {
    await t.harness.navigateByUrl('/climasur/clientes/c9/editar');
    await t.tick();
    t.http
      .expectOne('/api/v1/customers/c9')
      .flush(saved({ contactPhone: '11 4444-5555', notes: 'Portero eléctrico' }));
    await t.settle();

    expect(t.el().querySelector<HTMLInputElement>('#f-name')!.value).toBe('María Gómez');
    expect(t.el().querySelector<HTMLTextAreaElement>('#f-notes')!.value).toBe('Portero eléctrico');
    // En la edición no se ofrece cargar sede.
    expect(t.el().querySelector('#f-sStreet')).toBeNull();

    type(t.el(), '#f-email', 'maria@example.com');
    await t.settle();
    submit(t.el());
    await t.tick();
    const req = t.http.expectOne('/api/v1/customers/c9');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).not.toHaveProperty('site');
    const { body, opts } = validationError({ contactEmail: ['inválido'] });
    req.flush(body, opts);
    await t.settle();

    expect(t.el().textContent).toContain('Revisá el email');
    expect(router.url).toBe('/climasur/clientes/c9/editar');
  });

  it('muestra «No encontramos este cliente» si no existe o es de otra empresa', async () => {
    await t.harness.navigateByUrl('/climasur/clientes/otro/editar');
    await t.tick();
    t.http
      .expectOne('/api/v1/customers/otro')
      .flush(null, { status: 404, statusText: 'Not Found' });
    await t.settle();
    expect(t.el().textContent).toContain('No encontramos este cliente');
    expect(() => button(t.el(), 'Guardar')).toThrow();
  });
});
