import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { Me } from '../../core/api/api';
import { RegisterPage, slugify, slugSuggestions } from './register.page';

const me: Me = {
  user: { id: 'u1', email: 'laura@frionorte.example', displayName: 'Laura Gómez' },
  memberships: [
    {
      id: 'm1',
      role: 'OWNER',
      tenant: { id: 't1', name: 'Frío Norte', slug: 'frio-norte', status: 'ACTIVE', primaryColor: '#0F766E', primaryContrastColor: '#FFFFFF' },
    },
  ],
};

describe('slugify', () => {
  it('pasa el nombre a minúsculas sin acentos ni símbolos', () => {
    expect(slugify('Frío Norte Climatización')).toBe('frio-norte-climatizacion');
    expect(slugify('  ClimaSur & Asoc. ')).toBe('climasur-asoc');
  });

  it('corta en 40 caracteres sin dejar un guion al final', () => {
    const slug = slugify('Servicios Integrales de Refrigeración del Norte');
    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug.endsWith('-')).toBe(false);
  });

  it('sugiere alternativas válidas y distintas del identificador tomado', () => {
    expect(slugSuggestions('climasur', 'ClimaSur Servicios')).toEqual(['climasur-servicios', 'climasur-ar']);
    expect(slugSuggestions('climasur', 'ClimaSur')).toEqual(['climasur-ar', 'climasur-hvac']);
  });
});

describe('RegisterPage', () => {
  let fixture: ComponentFixture<RegisterPage>;
  let http: HttpTestingController;
  let router: Router;
  let el: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [RegisterPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(RegisterPage);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  const input = (id: string) => el.querySelector<HTMLInputElement>(`#reg-${id}`)!;
  const set = (id: string, value: string) => {
    input(id).value = value;
    input(id).dispatchEvent(new Event('input'));
  };
  const fillAll = () => {
    set('companyName', 'Frío Norte');
    set('ownerName', 'Laura Gómez');
    set('email', 'laura@frionorte.example');
    set('password', 'una-clave-larga');
  };
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  const submit = async () => {
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };

  it('completa el identificador a partir del nombre hasta que se edita', async () => {
    set('companyName', 'Frío Norte');
    await fixture.whenStable();
    expect(input('slug').value).toBe('frio-norte');

    set('slug', 'FrioNorte Cba');
    set('companyName', 'Frío Norte Climatización');
    await fixture.whenStable();
    expect(input('slug').value).toBe('frionorte-cba');
  });

  it('no llama a la API con campos vacíos y resume los errores', async () => {
    await submit();
    http.expectNone('/api/v1/auth/register');
    expect(el.querySelector('#reg-errors')!.textContent).toContain('Revisá 5 campos para continuar');
    expect(input('email').getAttribute('aria-invalid')).toBe('true');
  });

  it('registra la empresa y entra a ella', async () => {
    fillAll();
    await submit();
    const req = http.expectOne('/api/v1/auth/register');
    expect(req.request.body).toEqual({
      companyName: 'Frío Norte',
      slug: 'frio-norte',
      ownerName: 'Laura Gómez',
      email: 'laura@frionorte.example',
      password: 'una-clave-larga',
    });
    req.flush(me);
    await settle();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/frio-norte');
  });

  it('si el identificador está tomado lo marca y ofrece alternativas', async () => {
    fillAll();
    await submit();
    http
      .expectOne('/api/v1/auth/register')
      .flush(
        { error: { code: 'SLUG_TAKEN', message: 'x', requestId: 'r', details: { fields: { slug: ['x'] } } } },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();

    expect(el.textContent).toContain('Ese identificador no está disponible.');
    expect(el.querySelector('#reg-errors')!.textContent).toContain('Identificador corto: no está disponible');
    const chips = [...el.querySelectorAll<HTMLButtonElement>('button[type="button"].font-mono')];
    expect(chips.map((b) => b.textContent!.trim())).toEqual(['frio-norte-ar', 'frio-norte-hvac']);

    chips[0]!.click();
    await fixture.whenStable();
    expect(input('slug').value).toBe('frio-norte-ar');
    expect(el.querySelector('#reg-errors')).toBeNull();
  });

  it('si el email ya existe ofrece iniciar sesión', async () => {
    fillAll();
    await submit();
    http
      .expectOne('/api/v1/auth/register')
      .flush(
        { error: { code: 'EMAIL_TAKEN', message: 'x', requestId: 'r' } },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();

    expect(el.textContent).toContain('Ya existe una cuenta con ese email.');
    expect(el.querySelector('a[href="/login"]')!.textContent).toContain('Iniciar sesión con ese email');
  });

  it('avisa si no hay conexión', async () => {
    fillAll();
    await submit();
    http.expectOne('/api/v1/auth/register').error(new ProgressEvent('error'));
    await settle();
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('No pudimos conectarnos');
  });
});
