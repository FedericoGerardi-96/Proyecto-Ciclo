import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { CurrentTenant } from '../../core/api/api';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { BrandSettingsPage } from './brand-settings.page';

const tenant = (settings: Partial<CurrentTenant['settings']> = {}, name = 'ClimaSur Servicios'): CurrentTenant => ({
  id: 't1',
  name,
  slug: 'climasur',
  timezone: 'America/Argentina/Buenos_Aires',
  role: 'OWNER',
  settings: {
    primaryColor: '#0E7490',
    primaryContrastColor: '#FFFFFF',
    contactEmail: 'contacto@climasur.example',
    contactPhone: null,
    logoVersion: null,
    ...settings,
  },
});

describe('BrandSettingsPage', () => {
  let fixture: ComponentFixture<BrandSettingsPage>;
  let http: HttpTestingController;
  let context: TenantContextService;
  let el: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [BrandSettingsPage],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    context = TestBed.inject(TenantContextService);
    // Entra a la empresa como lo haría el shell.
    const entering = context.enter('climasur');
    http.expectOne('/api/v1/tenants/current').flush(tenant());
    await entering;

    fixture = TestBed.createComponent(BrandSettingsPage);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  afterEach(() => {
    http.verify();
    context.leave();
  });

  const input = (id: string) => el.querySelector<HTMLInputElement>(`#brand-${id}`)!;
  const set = (id: string, value: string) => {
    input(id).value = value;
    input(id).dispatchEvent(new Event('input'));
  };
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  const submit = async () => {
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };

  it('carga los datos de la empresa', () => {
    expect(input('name').value).toBe('ClimaSur Servicios');
    expect(input('color').value).toBe('#0E7490');
    expect(input('email').value).toBe('contacto@climasur.example');
    expect(input('phone').value).toBe('');
  });

  it('guarda, manda null en el contacto vacío y aplica la marca nueva', async () => {
    set('name', 'ClimaSur');
    set('color', 'b45309');
    set('email', '');
    await submit();

    const req = http.expectOne('/api/v1/tenants/current/settings');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ name: 'ClimaSur', primaryColor: '#B45309', contactEmail: null, contactPhone: null });
    req.flush(tenant({ primaryColor: '#B45309', contactEmail: null }, 'ClimaSur'));
    await settle();
    http.expectOne('/api/v1/me').flush({ user: {}, memberships: [] });

    expect(el.querySelector('form [role="status"]')!.textContent).toContain('Cambios guardados');
    expect(context.tenant()!.name).toBe('ClimaSur');
    expect(document.documentElement.style.getPropertyValue('--brand')).toBe('#B45309');
  });

  it('no guarda con errores y cuenta los campos marcados', async () => {
    set('name', '');
    set('color', '#12');
    await submit();
    http.expectNone('/api/v1/tenants/current/settings');
    expect(el.querySelector('form [role="alert"]')!.textContent).toContain('Revisá los 2 campos marcados.');
    expect(input('color').getAttribute('aria-invalid')).toBe('true');
  });

  it('marca los campos que rechaza la API', async () => {
    set('phone', '+54 11 4555-0101');
    await submit();
    http
      .expectOne('/api/v1/tenants/current/settings')
      .flush(
        { error: { code: 'VALIDATION_FAILED', message: 'x', requestId: 'r', details: { fields: { contactPhone: ['x'] } } } },
        { status: 422, statusText: 'Unprocessable Entity' },
      );
    await settle();
    expect(input('phone').getAttribute('aria-invalid')).toBe('true');
    expect(el.querySelector('form [role="alert"]')!.textContent).toContain('Revisá el campo marcado.');
  });

  it('avisa cuando el color es muy claro para enlaces', async () => {
    set('color', '#FACC15');
    await fixture.whenStable();
    expect(el.textContent).toContain('No cumple');
    expect(el.textContent).toContain('Este color es muy claro para usarlo en enlaces');
  });

  it('descartar vuelve a los datos guardados', async () => {
    set('name', 'Otro nombre');
    el.querySelector<HTMLButtonElement>('form button[type="button"]')!.click();
    await fixture.whenStable();
    expect(input('name').value).toBe('ClimaSur Servicios');
  });
});
