import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { CurrentTenant } from '../../../core/api/api';
import { TenantContextService } from '../../../core/tenant/tenant-context.service';
import type { CustomerSummary, Page } from '../business';
import { CustomersListPage } from './customers-list.page';

@Component({ template: '<p>Alta de cliente</p>' })
class NewCustomer {}

const tenant: CurrentTenant = {
  id: 't1',
  name: 'ClimaSur',
  slug: 'climasur',
  timezone: 'America/Argentina/Buenos_Aires',
  role: 'COORDINATOR',
  settings: {
    primaryColor: '#0E7490',
    primaryContrastColor: '#FFFFFF',
    contactEmail: null,
    contactPhone: null,
    logoVersion: null,
  },
};

const customer = (over: Partial<CustomerSummary> = {}): CustomerSummary => ({
  id: 'c1',
  type: 'PERSON',
  displayName: 'Juan Pérez',
  contactName: null,
  contactPhone: '11 5555-1234',
  contactEmail: null,
  siteCount: 2,
  localities: ['Lanús', 'Avellaneda'],
  ...over,
});

const page = (items: CustomerSummary[], total = items.length, n = 1): Page<CustomerSummary> => ({
  items,
  page: n,
  pageSize: 20,
  total,
});

describe('CustomersListPage', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let context: TenantContextService;

  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      await harness.fixture.whenStable();
    }
  };
  /** Deja correr timers y effects sin esperar estabilidad (hay pedidos pendientes). */
  const tick = async (ms = 0) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await new Promise((resolve) => setTimeout(resolve));
  };
  const el = () => harness.routeNativeElement!;
  const expectList = (params: Record<string, string>) =>
    http.expectOne(
      (req) =>
        req.url === '/api/v1/customers' &&
        Object.entries(params).every(([k, v]) => req.params.get(k) === v) &&
        req.params.keys().length === Object.keys(params).length,
    );

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: ':slug/clientes', component: CustomersListPage },
            { path: ':slug/clientes/nuevo', component: NewCustomer },
          ],
          withComponentInputBinding(),
        ),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    context = TestBed.inject(TenantContextService);
    const entering = context.enter('climasur');
    http.expectOne('/api/v1/tenants/current').flush(tenant);
    await entering;
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    http.verify();
    context.leave();
  });

  it('lista los clientes con sus localidades y cantidad de sedes', async () => {
    await harness.navigateByUrl('/climasur/clientes');
    expectList({ page: '1', pageSize: '20' }).flush(page([customer()]));
    await settle();

    const text = el().textContent!;
    expect(text).toContain('Juan Pérez');
    expect(text).toContain('Lanús, Avellaneda');
    expect(text).toContain('2 sedes');
    expect(text).toContain('1 cliente');
  });

  it('muestra el estado vacío cuando todavía no hay clientes', async () => {
    await harness.navigateByUrl('/climasur/clientes');
    expectList({ page: '1', pageSize: '20' }).flush(page([]));
    await settle();

    expect(el().querySelector('#buscar')).toBeNull();
    expect(el().textContent).toContain('Todavía no cargaste clientes');
  });

  it('muestra un error con opción de reintentar si falla la carga', async () => {
    await harness.navigateByUrl('/climasur/clientes');
    expectList({ page: '1', pageSize: '20' }).flush(null, { status: 500, statusText: 'Error' });
    await settle();

    const retry = [...el().querySelectorAll('button')].find((b) =>
      b.textContent!.includes('Reintentar'),
    );
    expect(retry).toBeDefined();
    retry!.click();
    await tick();
    expectList({ page: '1', pageSize: '20' }).flush(page([customer()]));
    await settle();
    expect(el().textContent).toContain('Juan Pérez');
  });

  it('busca al escribir, guarda la búsqueda en la URL y ofrece crear el cliente si no hay resultados', async () => {
    await harness.navigateByUrl('/climasur/clientes?pagina=2');
    expectList({ page: '2', pageSize: '20' }).flush(page([customer()], 21, 2));
    await settle();

    const box = el().querySelector<HTMLInputElement>('#buscar')!;
    box.value = 'maria gomez';
    box.dispatchEvent(new Event('input'));
    await tick(350);

    const router = TestBed.inject(Router);
    // La búsqueda vuelve a la primera página.
    expect(router.url).toBe('/climasur/clientes?q=maria%20gomez');
    expectList({ page: '1', pageSize: '20', search: 'maria gomez' }).flush(page([]));
    await settle();

    expect(el().textContent).toContain('«maria gomez»');
    const create = [...el().querySelectorAll('button')].find((b) =>
      b.textContent!.includes('Crear'),
    );
    create!.click();
    await tick();
    expect(router.url).toBe('/climasur/clientes/nuevo');
    expect(router.lastSuccessfulNavigation()?.extras.state).toEqual({ displayName: 'Maria Gomez' });
  });
});
