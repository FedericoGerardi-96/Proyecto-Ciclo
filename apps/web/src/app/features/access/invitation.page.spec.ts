import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { InvitationPreview, Me } from '../../core/api/api';
import { InvitationPage } from './invitation.page';

const TOKEN = 'Abc_123-'.repeat(5) + 'xyz';

const preview = (overrides: Partial<InvitationPreview> = {}): InvitationPreview => ({
  tenant: {
    name: 'ClimaSur',
    slug: 'climasur',
    primaryColor: '#0E7490',
    primaryContrastColor: '#FFFFFF',
  },
  email: 'martin@climasur.example',
  role: 'TECHNICIAN',
  invitedBy: 'Ana Pereyra',
  expiresAt: '2026-12-23T15:00:00.000Z',
  accountExists: false,
  signedInAsInvitee: false,
  ...overrides,
});

const me = (email: string): Me => ({
  user: { id: 'u1', email, displayName: 'Alguien' },
  memberships: [],
});

describe('InvitationPage', () => {
  let fixture: ComponentFixture<InvitationPage>;
  let http: HttpTestingController;
  let router: Router;
  let el: HTMLElement;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };

  /** Abre `/invitacion#<token>` con la sesión indicada (`null` = sin sesión). */
  const open = async (
    session: Me | null,
    response: InvitationPreview | string = preview(),
    token = TOKEN,
  ) => {
    TestBed.configureTestingModule({
      imports: [InvitationPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'url', 'get').mockReturnValue(`/invitacion#${token}`);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(InvitationPage);
    el = fixture.nativeElement as HTMLElement;
    if (token !== TOKEN) return settle();

    const req = http.expectOne('/api/v1/invitations/preview');
    expect(req.request.body).toEqual({ token: TOKEN });
    if (response === 'error') req.error(new ProgressEvent('error'));
    else if (typeof response === 'string') {
      req.flush(
        { error: { code: response, message: 'x' } },
        { status: response === 'INVITATION_NOT_FOUND' ? 404 : 410, statusText: 'x' },
      );
    } else req.flush(response);
    const meReq = http.expectOne('/api/v1/me');
    if (session) meReq.flush(session);
    else
      meReq.flush(
        { error: { code: 'UNAUTHENTICATED' } },
        { status: 401, statusText: 'Unauthorized' },
      );
    await settle();
  };

  const text = () => el.textContent?.replace(/\s+/g, ' ') ?? '';
  const set = (id: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(id)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const submit = async () => {
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
  };

  afterEach(() => http.verify());

  it('sin token válido no consulta la API y explica qué hacer', async () => {
    await open(null, preview(), 'cortado');
    expect(el.querySelector('h1')?.textContent).toContain('El enlace no es válido');
  });

  it('muestra la empresa, quién invita y el rol', async () => {
    await open(null);
    expect(el.querySelector('h1')?.textContent).toContain('Te invitaron a sumarte como técnico');
    expect(text()).toContain('Ana Pereyra te invitó a usar Ciclo en ClimaSur');
    expect(text()).toContain('martin@climasur.example');
    expect(document.documentElement.style.getPropertyValue('--brand')).not.toBe('');
  });

  it('sin cuenta: pide nombre y contraseña, crea la cuenta y entra a la empresa', async () => {
    await open(null);
    expect(text()).toContain('Creá tu cuenta');

    await submit();
    expect(text()).toContain('Ingresá tu nombre y apellido.');
    expect(text()).toContain('Elegí una contraseña.');

    set('#inv-name', ' Martín Díaz ');
    set('#inv-pass', 'una clave larga');
    await submit();

    const req = http.expectOne('/api/v1/invitations/accept');
    expect(req.request.body).toEqual({
      token: TOKEN,
      displayName: 'Martín Díaz',
      password: 'una clave larga',
    });
    req.flush({ ...me('martin@climasur.example'), slug: 'climasur' });
    await settle();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/climasur');
  });

  it('con cuenta: pide su contraseña y avisa si no es correcta', async () => {
    await open(null, preview({ accountExists: true }));
    expect(text()).toContain('Confirmá que sos vos');
    expect(el.querySelector('#inv-name')).toBeNull();

    set('#inv-pass', 'otra');
    await submit();
    const req = http.expectOne('/api/v1/invitations/accept');
    expect(req.request.body).toEqual({ token: TOKEN, password: 'otra' });
    req.flush(
      { error: { code: 'INVALID_CREDENTIALS', message: 'x' } },
      { status: 401, statusText: 'Unauthorized' },
    );
    await settle();

    expect(text()).toContain('La contraseña no es correcta.');
    expect(el.querySelector('#inv-pass')?.getAttribute('aria-invalid')).toBe('true');
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('con la sesión de la cuenta invitada acepta con un botón', async () => {
    await open(
      me('martin@climasur.example'),
      preview({ accountExists: true, signedInAsInvitee: true }),
    );
    expect(el.querySelector('#inv-pass')).toBeNull();

    await submit();
    const req = http.expectOne('/api/v1/invitations/accept');
    expect(req.request.body).toEqual({ token: TOKEN });
    req.flush({ ...me('martin@climasur.example'), slug: 'climasur' });
    await settle();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/climasur');
  });

  it('con la sesión de otra cuenta, primero ofrece cerrarla', async () => {
    await open(me('ana@climasur.example'));
    expect(text()).toContain('Tenés abierta la sesión de ana@climasur.example');
    expect(el.querySelector('form')).toBeNull();

    [...el.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Cerrar esa sesión'))!
      .click();
    http.expectOne('/api/v1/auth/logout').flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    expect(text()).toContain('Creá tu cuenta');
  });

  it.each([
    ['INVITATION_EXPIRED', 'Esta invitación venció'],
    ['INVITATION_REVOKED', 'Esta invitación fue anulada'],
    ['INVITATION_ACCEPTED', 'Esta invitación ya se usó'],
    ['INVITATION_NOT_FOUND', 'El enlace no es válido'],
  ])('%s: explica qué pasó', async (code, title) => {
    await open(null, code);
    expect(el.querySelector('h1')?.textContent).toContain(title);
  });

  it('sin conexión ofrece reintentar', async () => {
    await open(null, 'error');
    expect(el.querySelector('h1')?.textContent).toContain('No pudimos abrir la invitación');
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar'))!.click();
    http.expectOne('/api/v1/invitations/preview').flush(preview());
    await settle();
    expect(el.querySelector('h1')?.textContent).toContain('Te invitaron');
  });
});
