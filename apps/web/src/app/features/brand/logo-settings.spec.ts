import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { CurrentTenant } from '../../core/api/api';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { LogoFileService, UnreadableImageError } from './logo-file.service';
import { LogoSettings } from './logo-settings';

const LOGO = '/api/v1/tenants/current/logo';

const tenant = (logoVersion: string | null): CurrentTenant => ({
  id: 't1',
  name: 'ClimaSur Servicios',
  slug: 'climasur',
  timezone: 'America/Argentina/Buenos_Aires',
  role: 'OWNER',
  settings: {
    primaryColor: '#0E7490',
    primaryContrastColor: '#FFFFFF',
    contactEmail: null,
    contactPhone: null,
    logoVersion,
  },
});

describe('LogoSettings', () => {
  let fixture: ComponentFixture<LogoSettings>;
  let http: HttpTestingController;
  let context: TenantContextService;
  let el: HTMLElement;
  const prepare = vi.fn<(file: Blob) => Promise<Blob>>();
  const png = new Blob(['png'], { type: 'image/png' });

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === name);
  const choose = async () => {
    const input = el.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], 'logo.webp')] });
    input.dispatchEvent(new Event('change'));
    await settle();
  };

  async function setup(logoVersion: string | null): Promise<void> {
    // jsdom no implementa las direcciones blob.
    let count = 0;
    URL.createObjectURL = () => `blob:logo-${++count}`;
    URL.revokeObjectURL = () => undefined;
    prepare.mockReset().mockResolvedValue(png);
    TestBed.configureTestingModule({
      imports: [LogoSettings],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LogoFileService, useValue: { prepare } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    context = TestBed.inject(TenantContextService);
    const entering = context.enter('climasur');
    http.expectOne('/api/v1/tenants/current').flush(tenant(logoVersion));
    await entering;
    if (logoVersion) http.expectOne(LOGO).flush(png);
    fixture = TestBed.createComponent(LogoSettings);
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    await settle();
  }

  afterEach(() => {
    http.verify();
    context.leave();
    el.remove();
  });

  it('sin logo muestra las iniciales; al subir uno lo muestra y avisa', async () => {
    await setup(null);
    expect(el.textContent).toContain('CS');
    expect(button('Quitar logo')).toBeUndefined();

    await choose();
    const req = http.expectOne(LOGO);
    expect(req.request.method).toBe('PUT');
    expect(req.request.headers.get('Content-Type')).toBe('image/png');
    expect(req.request.body).toBe(png);
    expect(button('Subiendo…')!.getAttribute('aria-disabled')).toBe('true');
    req.flush(tenant('v1'));
    await settle();
    http.expectOne({ method: 'GET', url: LOGO }).flush(png);
    await settle();

    expect(el.querySelector('img')!.getAttribute('src')).toBe('blob:logo-1');
    expect(el.querySelector('[role="status"]')!.textContent).toContain('Logo guardado');
    expect(button('Cambiar logo')).toBeDefined();
  });

  it('al quitarlo vuelven las iniciales y el foco queda en «Subir logo»', async () => {
    await setup('v1');
    button('Quitar logo')!.click();
    await settle();
    const req = http.expectOne(LOGO);
    expect(req.request.method).toBe('DELETE');
    req.flush(tenant(null));
    await settle();

    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('[role="status"]')!.textContent).toContain('Logo quitado');
    expect(document.activeElement).toBe(button('Subir logo'));
  });

  it('un archivo que no es imagen no se manda', async () => {
    await setup(null);
    prepare.mockRejectedValue(new UnreadableImageError());
    await choose();
    http.expectNone(LOGO);
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('No pudimos abrir ese archivo');
  });

  it('si falla la conexión avisa y conserva el logo anterior', async () => {
    await setup('v1');
    await choose();
    http.expectOne(LOGO).error(new ProgressEvent('error'));
    await settle();
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('No se guardó');
    expect(el.querySelector('img')).not.toBeNull();
  });
});
