import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import type { Type } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ForgotPasswordPage } from './forgot-password.page';
import { ResetPasswordPage } from './reset-password.page';

const TOKEN = 'Abc_123-'.repeat(5) + 'xyz';
const FORGOT = '/api/v1/auth/password/forgot';
const RESET = '/api/v1/auth/password/reset';

describe('Recuperar la contraseña', () => {
  let fixture: ComponentFixture<unknown>;
  let http: HttpTestingController;
  let router: Router;
  let el: HTMLElement;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  const open = async (page: Type<unknown>, url = '/') => {
    TestBed.configureTestingModule({
      imports: [page],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'url', 'get').mockReturnValue(url);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(page);
    el = fixture.nativeElement as HTMLElement;
    await settle();
  };
  const submit = async (id: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(id)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
  };
  const text = () => el.textContent?.replace(/\s+/g, ' ') ?? '';
  const fail = async (url: string, status: number, code: string) => {
    http.expectOne(url).flush({ error: { code } }, { status, statusText: 'x' });
    await settle();
  };

  afterEach(() => http.verify());

  describe('pedir el enlace', () => {
    beforeEach(() => open(ForgotPasswordPage));

    it('no llama a la API con un email mal escrito', async () => {
      await submit('#forgot-email', 'no-es-email');
      http.expectNone(FORGOT);
      expect(text()).toContain('Revisá el formato del email.');
    });

    it('pide el enlace sin afirmar que la cuenta existe', async () => {
      await submit('#forgot-email', 'ana@climasur.example');
      const req = http.expectOne(FORGOT);
      expect(req.request.body).toEqual({ email: 'ana@climasur.example' });
      req.flush(null, { status: 202, statusText: 'Accepted' });
      await settle();
      expect(text()).toContain('Revisá tu email');
      expect(text()).toContain('Si ana@climasur.example tiene cuenta en Ciclo');
    });

    it.each([
      [429, 'Demasiados intentos'],
      [503, 'Por ahora no podemos mandar emails'],
      [500, 'No pudimos conectarnos'],
    ])('con un %i no dice que se mandó y deja reintentar', async (status, message) => {
      await submit('#forgot-email', 'ana@climasur.example');
      await fail(FORGOT, status, 'X');
      expect(el.querySelector('[role="alert"]')!.textContent).toContain(message);
      expect(text()).not.toContain('Revisá tu email');
      expect(el.querySelector<HTMLInputElement>('#forgot-email')!.value).toBe(
        'ana@climasur.example',
      );
    });
  });

  describe('elegir la contraseña nueva', () => {
    it('con un enlace incompleto ofrece pedir otro, sin llamar a la API', async () => {
      await open(ResetPasswordPage, '/contrasena#cortado');
      expect(text()).toContain('Este enlace ya no sirve');
      expect(el.querySelector('a[href="/recuperar"]')).not.toBeNull();
    });

    it('valida el largo antes de mandar', async () => {
      await open(ResetPasswordPage, `/contrasena#${TOKEN}`);
      await submit('#reset-pass', 'corta');
      http.expectNone(RESET);
      expect(text()).toContain('Usá entre 10 y 128 caracteres.');
    });

    it('la guarda y lleva a iniciar sesión', async () => {
      await open(ResetPasswordPage, `/contrasena#${TOKEN}`);
      await submit('#reset-pass', 'una clave nueva 456');
      const req = http.expectOne(RESET);
      expect(req.request.body).toEqual({ token: TOKEN, password: 'una clave nueva 456' });
      req.flush(null, { status: 204, statusText: 'No Content' });
      await settle();
      expect(router.navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: { motivo: 'contrasena' },
        replaceUrl: true,
      });
    });

    it('si el enlace venció ofrece pedir otro', async () => {
      await open(ResetPasswordPage, `/contrasena#${TOKEN}`);
      await submit('#reset-pass', 'una clave nueva 456');
      await fail(RESET, 410, 'RESET_LINK_INVALID');
      expect(text()).toContain('Este enlace ya no sirve');
    });

    it('sin conexión conserva lo escrito y deja reintentar', async () => {
      await open(ResetPasswordPage, `/contrasena#${TOKEN}`);
      await submit('#reset-pass', 'una clave nueva 456');
      http.expectOne(RESET).error(new ProgressEvent('error'));
      await settle();
      expect(text()).toContain('No pudimos guardarla');
      expect(el.querySelector<HTMLInputElement>('#reset-pass')!.value).toBe('una clave nueva 456');
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });
});
