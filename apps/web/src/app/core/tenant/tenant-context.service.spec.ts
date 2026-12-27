import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { TenantContextService, tenantHeaderInterceptor } from './tenant-context.service';

describe('TenantContextService', () => {
  let http: HttpTestingController;
  let context: TenantContextService;
  const root = document.documentElement.style;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([tenantHeaderInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    context = TestBed.inject(TenantContextService);
  });

  afterEach(() => {
    http.verify();
    context.leave();
  });

  it('al entrar pide la empresa con X-Tenant y aplica su marca; al salir vuelve la neutra', async () => {
    const entering = context.enter('frionorte');
    const req = http.expectOne('/api/v1/tenants/current');
    expect(req.request.headers.get('X-Tenant')).toBe('frionorte');
    req.flush({
      id: 't1',
      name: 'Frío Norte Climatización',
      slug: 'frionorte',
      timezone: 'America/Argentina/Cordoba',
      role: 'COORDINATOR',
      settings: { primaryColor: '#B45309', primaryContrastColor: '#FFFFFF', contactEmail: null, contactPhone: null, logoVersion: null },
    });
    await entering;

    expect(root.getPropertyValue('--brand')).toBe('#B45309');
    context.leave();
    expect(root.getPropertyValue('--brand')).toBe('');
  });

  it('no manda X-Tenant a rutas globales (auth, me)', async () => {
    const entering = context.enter('climasur');
    http.expectOne('/api/v1/tenants/current').flush({
      id: 't1',
      name: 'ClimaSur',
      slug: 'climasur',
      timezone: 'America/Argentina/Buenos_Aires',
      role: 'OWNER',
      settings: { primaryColor: '#0E7490', primaryContrastColor: '#FFFFFF', contactEmail: null, contactPhone: null, logoVersion: null },
    });
    await entering;

    const client = TestBed.inject(HttpClient);
    void firstValueFrom(client.get('/api/v1/me'));
    expect(http.expectOne('/api/v1/me').request.headers.has('X-Tenant')).toBe(false);
  });

  it('si la API rechaza la empresa, no queda ningún contexto ni marca aplicada', async () => {
    const entering = context.enter('ajena');
    http
      .expectOne('/api/v1/tenants/current')
      .flush({ error: { code: 'TENANT_NOT_FOUND' } }, { status: 404, statusText: 'Not Found' });
    await expect(entering).rejects.toBeTruthy();

    expect(context.slug()).toBeNull();
    expect(root.getPropertyValue('--brand')).toBe('');
  });
});
