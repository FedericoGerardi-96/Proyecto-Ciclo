import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { CurrentTenant, Invitation, Me, Role, TenantMember } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { MembersPage } from './members.page';

const tenant = (role: Role): CurrentTenant => ({
  id: 't1',
  name: 'ClimaSur',
  slug: 'climasur',
  timezone: 'America/Argentina/Buenos_Aires',
  role,
  settings: {
    primaryColor: '#0E7490',
    primaryContrastColor: '#FFFFFF',
    contactEmail: null,
    contactPhone: null,
    logoVersion: null,
  },
});

const member = (
  id: string,
  role: Role,
  name: string,
  status: TenantMember['status'] = 'ACTIVE',
): TenantMember => ({
  id,
  role,
  status,
  user: { id: `u-${id}`, displayName: name, email: `${id}@climasur.example` },
});

const MEMBERS = [
  member('ana', 'OWNER', 'Ana Pereyra'),
  member('carlos', 'COORDINATOR', 'Carlos Gómez'),
  member('diego', 'TECHNICIAN', 'Diego Ruiz'),
  member('lucia', 'TECHNICIAN', 'Lucía Benítez', 'DISABLED'),
];

const invitation = (overrides: Partial<Invitation> = {}): Invitation => ({
  id: 'inv1',
  email: 'martin@climasur.example',
  role: 'TECHNICIAN',
  expiresAt: '2026-12-23T15:00:00.000Z',
  expired: false,
  createdAt: '2026-12-16T15:00:00.000Z',
  invitedBy: { displayName: 'Ana Pereyra' },
  ...overrides,
});

const TOKEN = 'A'.repeat(43);

describe('MembersPage', () => {
  let fixture: ComponentFixture<MembersPage>;
  let http: HttpTestingController;
  let context: TenantContextService;
  let el: HTMLElement;

  const setup = async (role: Role, invitations: Invitation[] = [invitation()]) => {
    TestBed.configureTestingModule({
      imports: [MembersPage],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    context = TestBed.inject(TenantContextService);
    const session = TestBed.inject(SessionService);
    const loading = session.ensureLoaded();
    http.expectOne('/api/v1/me').flush({
      user: {
        id: role === 'OWNER' ? 'u-ana' : 'u-carlos',
        email: 'x@climasur.example',
        displayName: 'X',
      },
      memberships: [],
    } satisfies Me);
    await loading;
    const entering = context.enter('climasur');
    http.expectOne('/api/v1/tenants/current').flush(tenant(role));
    await entering;

    fixture = TestBed.createComponent(MembersPage);
    el = fixture.nativeElement as HTMLElement;
    http.expectOne('/api/v1/tenants/current/members').flush(MEMBERS);
    http.expectOne('/api/v1/tenants/current/invitations').flush(invitations);
    await settle();
  };

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  const button = (text: string, root: ParentNode = el) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.replace(/\s+/g, ' ').trim().startsWith(text),
    );
  const dialog = () => el.querySelector<HTMLElement>('[role="dialog"]');
  const text = () => el.textContent?.replace(/\s+/g, ' ') ?? '';

  afterEach(() => {
    http.verify();
    context.leave();
  });

  it('resume miembros e invitaciones pendientes', async () => {
    await setup('OWNER');
    expect(text()).toContain('4 personas, 1 sin acceso, 1 invitación pendiente.');
    expect(text()).toContain('martin@climasur.example');
    expect(text()).toContain('Vence miércoles 23/12');
  });

  it('el coordinador consulta, pero no invita ni cambia accesos', async () => {
    await setup('COORDINATOR');
    expect(button('Invitar persona')).toBeUndefined();
    expect(button('Enlace nuevo')).toBeUndefined();
    expect(button('Quitar acceso')).toBeUndefined();
  });

  it('el propietario no puede quitarse el acceso ni quitárselo a otro propietario', async () => {
    await setup('OWNER');
    const desktop = el.querySelector('table')!;
    const rows = [...desktop.querySelectorAll('tbody tr')];
    expect(rows[0]!.querySelector('button')).toBeNull(); // Ana, propietaria
    expect(rows[1]!.textContent).toContain('Quitar acceso');
    expect(rows[3]!.textContent).toContain('Devolver acceso');
  });

  it('invita: valida el email, manda email y rol, y muestra el enlace una vez', async () => {
    await setup('OWNER', []);
    button('Invitar persona')!.click();
    await settle();
    expect(dialog()?.getAttribute('aria-modal')).toBe('true');

    button('Crear invitación', dialog()!)!.click();
    await settle();
    expect(text()).toContain('Ingresá el email de la persona.');

    const email = el.querySelector<HTMLInputElement>('#inv-email')!;
    email.value = ' Martin@ClimaSur.example ';
    email.dispatchEvent(new Event('input'));
    const coordinator = [
      ...dialog()!.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
    ][1]!;
    coordinator.click();
    button('Crear invitación', dialog()!)!.click();
    await settle();

    const req = http.expectOne('/api/v1/tenants/current/invitations');
    expect(req.request.body).toEqual({ email: 'martin@climasur.example', role: 'COORDINATOR' });
    req.flush({ invitation: invitation({ role: 'COORDINATOR' }), token: TOKEN });
    await settle();

    expect(el.querySelector<HTMLInputElement>('#inv-link')!.value).toBe(
      `${location.origin}/invitacion#${TOKEN}`,
    );
    expect(text()).toContain('Sirve una sola vez');
    expect(text()).toContain('Invitación creada para martin@climasur.example.');
  });

  it('explica cuando la persona ya es miembro o ya tiene una invitación', async () => {
    await setup('OWNER', []);
    button('Invitar persona')!.click();
    await settle();
    const email = el.querySelector<HTMLInputElement>('#inv-email')!;
    email.value = 'diego@climasur.example';
    email.dispatchEvent(new Event('input'));

    button('Crear invitación', dialog()!)!.click();
    http
      .expectOne('/api/v1/tenants/current/invitations')
      .flush(
        { error: { code: 'ALREADY_MEMBER', message: 'x' } },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();
    expect(text()).toContain('Esa persona ya es miembro de la empresa.');
    expect(email.getAttribute('aria-invalid')).toBe('true');
  });

  it('genera un enlace nuevo para una invitación vencida', async () => {
    await setup('OWNER', [invitation({ expired: true })]);
    expect(text()).toContain('El enlace venció');

    button('Enlace nuevo')!.click();
    const req = http.expectOne('/api/v1/tenants/current/invitations/inv1/link');
    req.flush({ invitation: invitation(), token: TOKEN });
    await settle();

    expect(dialog()?.textContent).toContain('Enlace nuevo listo');
    expect(text()).not.toContain('El enlace venció');
  });

  it('anula con confirmación', async () => {
    await setup('OWNER');
    button('Anular')!.click();
    await settle();
    expect(dialog()?.textContent).toContain('deja de funcionar');

    button('Anular invitación', dialog()!)!.click();
    const req = http.expectOne('/api/v1/tenants/current/invitations/inv1');
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    expect(dialog()).toBeNull();
    expect(text()).toContain('Invitación para martin@climasur.example anulada.');
    expect(el.querySelector('#pend-t')).toBeNull();
  });

  it('quita el acceso con confirmación y, si falla la red, lo avisa sin cerrar la hoja', async () => {
    await setup('OWNER');
    button('Quitar acceso', el.querySelector('table')!)!.click();
    await settle();
    expect(dialog()?.textContent).toContain('¿Quitarle el acceso a Carlos Gómez?');

    button('Quitar acceso', dialog()!)!.click();
    http.expectOne('/api/v1/tenants/current/members/carlos').error(new ProgressEvent('error'));
    await settle();
    expect(dialog()?.textContent).toContain('No se guardó');

    button('Quitar acceso', dialog()!)!.click();
    const req = http.expectOne('/api/v1/tenants/current/members/carlos');
    expect(req.request.body).toEqual({ status: 'DISABLED' });
    req.flush(member('carlos', 'COORDINATOR', 'Carlos Gómez', 'DISABLED'));
    await settle();

    expect(dialog()).toBeNull();
    expect(text()).toContain('Carlos Gómez ya no puede entrar a ClimaSur.');
    expect(text()).toContain('2 sin acceso');
  });
});
