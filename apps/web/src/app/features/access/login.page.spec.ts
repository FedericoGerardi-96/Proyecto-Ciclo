import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { Me } from '../../core/api/api';
import { LoginPage } from './login.page';

const membership = (slug: string, status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE') => ({
  id: `m-${slug}`,
  role: 'TECHNICIAN' as const,
  tenant: { id: `t-${slug}`, name: slug, slug, status, primaryColor: '#0E7490', primaryContrastColor: '#FFFFFF' },
});

const me = (...slugs: string[]): Me => ({
  user: { id: 'u1', email: 'lucia@tecnica.example', displayName: 'Lucía Benítez' },
  memberships: slugs.map((s) => membership(s)),
});

describe('LoginPage', () => {
  let fixture: ComponentFixture<LoginPage>;
  let http: HttpTestingController;
  let router: Router;
  let el: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(LoginPage);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  const fill = (email: string, password: string) => {
    const set = (id: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(id)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    set('#login-email', email);
    set('#login-pass', password);
  };

  /** Deja terminar las promesas del login (respuesta HTTP → señales) y re-renderiza. */
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };

  const submit = async () => {
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };

  it('no llama a la API con campos vacíos y marca los errores', async () => {
    await submit();
    http.expectNone('/api/v1/auth/login');
    expect(el.textContent).toContain('Ingresá tu email.');
    expect(el.querySelector('#login-email')!.getAttribute('aria-invalid')).toBe('true');
  });

  it('con credenciales inválidas muestra el error y limpia la contraseña', async () => {
    fill('lucia@tecnica.example', 'mala-clave');
    await submit();
    http
      .expectOne('/api/v1/auth/login')
      .flush(
        { error: { code: 'INVALID_CREDENTIALS', message: 'x', requestId: 'r' } },
        { status: 401, statusText: 'Unauthorized' },
      );
    await settle();

    expect(el.querySelector('[role="alert"]')!.textContent).toContain('Email o contraseña incorrectos');
    expect(el.querySelector<HTMLInputElement>('#login-pass')!.value).toBe('');
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('tras demasiados intentos bloquea el botón con la cuenta regresiva de la API', async () => {
    fill('lucia@tecnica.example', 'clave-cualquiera');
    await submit();
    http
      .expectOne('/api/v1/auth/login')
      .flush(
        { error: { code: 'TOO_MANY_REQUESTS', message: 'x', requestId: 'r' } },
        { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After-auth': '48' } },
      );
    await settle();

    expect(el.querySelector('[role="alert"]')!.textContent).toContain('0:48');
    expect(el.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
  });

  it('con una sola empresa entra directo a ella', async () => {
    fill('lucia@tecnica.example', 'ciclo-demo-2026');
    await submit();
    const req = http.expectOne('/api/v1/auth/login');
    expect(req.request.body).toEqual({ email: 'lucia@tecnica.example', password: 'ciclo-demo-2026' });
    req.flush(me('climasur'));
    await settle();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/climasur');
  });

  it('con varias empresas va al selector', async () => {
    fill('lucia@tecnica.example', 'ciclo-demo-2026');
    await submit();
    http.expectOne('/api/v1/auth/login').flush(me('climasur', 'frionorte'));
    await settle();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('avisa que la contraseña se cambió y ofrece recuperarla', async () => {
    fixture.componentRef.setInput('motivo', 'contrasena');
    await fixture.whenStable();
    expect(el.querySelector('[role="status"]')!.textContent).toContain('Cambiaste tu contraseña');
    expect(el.querySelector('a[href="/recuperar"]')!.textContent).toContain('Olvidé mi contraseña');
  });

  it('avisa cuando la sesión venció', async () => {
    fixture.componentRef.setInput('motivo', 'vencida');
    await fixture.whenStable();
    expect(el.querySelector('[role="status"]')!.textContent).toContain('Tu sesión venció');
  });
});
