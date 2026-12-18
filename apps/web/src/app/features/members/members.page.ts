import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  API,
  apiErrorCode,
  type InvitableRole,
  type Invitation,
  type InvitationLink,
  invitationUrl,
  type MembershipStatus,
  ROLE_LABEL,
  type TenantMember,
} from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { initials } from '../../core/theme/theme.service';
import { Icon, type IconName } from '../../shared/ui/icon';
import { RoleIcon } from '../../shared/ui/role-icon';

const STATUS: Record<MembershipStatus, { label: string; icon: IconName; tone: string }> = {
  ACTIVE: { label: 'Activo', icon: 'check', tone: 'border-success-line bg-success-bg text-success' },
  DISABLED: { label: 'Sin acceso', icon: 'ban', tone: 'border-[#C3C9D0] bg-surface-muted text-[#4A525C]' },
};

/** Qué puede hacer cada rol invitable, en una línea (matriz §3.2). */
export const ROLE_OPTIONS: { value: InvitableRole; label: string; hint: string }[] = [
  { value: 'TECHNICIAN', label: 'Técnico', hint: 'Ve solo sus visitas y las completa desde el celular.' },
  {
    value: 'COORDINATOR',
    label: 'Coordinador',
    hint: 'Carga clientes, equipos y órdenes, y arma la agenda. No cambia la marca ni el personal.',
  },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Sheet =
  | { kind: 'invite' }
  | { kind: 'link'; link: InvitationLink; renewed: boolean }
  | { kind: 'revoke'; invitation: Invitation }
  | { kind: 'access'; member: TenantMember; status: MembershipStatus };

/**
 * Miembros de la empresa (artboards AppDeskMiembros / AppMovilMiembros):
 * tabla en escritorio, tarjetas en celular. El propietario además invita
 * personas por enlace (ADR-006), administra las invitaciones pendientes y
 * quita o devuelve el acceso. El coordinador solo consulta.
 */
@Component({
  selector: 'ciclo-members-page',
  imports: [Icon, RoleIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './members.page.html',
  host: {
    class: 'flex flex-col gap-5 lg:gap-7',
    '(document:keydown.escape)': 'closeSheet()',
  },
})
export class MembersPage {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  protected readonly tenant = inject(TenantContextService).tenant;

  protected readonly roleOptions = ROLE_OPTIONS;
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  private readonly list = signal<TenantMember[]>([]);
  protected readonly invitations = signal<Invitation[]>([]);
  /** Confirmación de la última acción, anunciada a lectores de pantalla. */
  protected readonly notice = signal<string | null>(null);

  protected readonly isOwner = computed(() => this.tenant()?.role === 'OWNER');

  protected readonly members = computed(() => {
    const myId = this.session.me()?.user.id;
    return this.list().map((m) => {
      const isMe = m.user.id === myId;
      return {
        ...m,
        initials: initials(m.user.displayName),
        isMe,
        roleLabel: ROLE_LABEL[m.role],
        badge: STATUS[m.status],
        disabled: m.status === 'DISABLED',
        // Nunca sobre un propietario ni sobre uno mismo (la API también lo impide).
        canChange: this.isOwner() && !isMe && m.role !== 'OWNER',
      };
    });
  });

  protected readonly pending = computed(() =>
    this.invitations().map((i) => ({
      ...i,
      roleLabel: ROLE_LABEL[i.role],
      when: i.expired ? 'El enlace venció' : `Vence ${this.formatDate(i.expiresAt)}`,
    })),
  );

  protected readonly summary = computed(() => {
    const total = this.list().length;
    const people = total === 1 ? '1 persona' : `${total} personas`;
    const off = this.list().filter((m) => m.status === 'DISABLED').length;
    const invited = this.invitations().length;
    const parts = [people];
    if (off > 0) parts.push(off === 1 ? '1 sin acceso' : `${off} sin acceso`);
    if (invited > 0) parts.push(invited === 1 ? '1 invitación pendiente' : `${invited} invitaciones pendientes`);
    return `${parts.join(', ')}.`;
  });

  // --- Hoja ------------------------------------------------------------------

  private readonly sheetEl = viewChild<ElementRef<HTMLElement>>('sheetEl');
  private returnFocus: HTMLElement | null = null;
  protected readonly sheet = signal<Sheet | null>(null);
  protected readonly saving = signal(false);
  protected readonly sheetError = signal<'network' | null>(null);

  protected readonly email = signal('');
  protected readonly role = signal<InvitableRole>('TECHNICIAN');
  protected readonly emailError = signal<string | null>(null);
  protected readonly copied = signal(false);
  protected readonly canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  protected readonly sheetTitle = computed(() => {
    const s = this.sheet();
    switch (s?.kind) {
      case 'invite':
        return 'Invitar persona';
      case 'link':
        return s.renewed ? 'Enlace nuevo listo' : 'Invitación lista';
      case 'revoke':
        return '¿Anular la invitación?';
      case 'access':
        return s.status === 'DISABLED' ? `¿Quitarle el acceso a ${s.member.user.displayName}?` : `¿Devolverle el acceso a ${s.member.user.displayName}?`;
      default:
        return '';
    }
  });

  protected readonly linkUrl = computed(() => {
    const s = this.sheet();
    return s?.kind === 'link' ? invitationUrl(s.link.token) : '';
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const [members, invitations] = await Promise.all([
        firstValueFrom(this.http.get<TenantMember[]>(`${API}/tenants/current/members`)),
        firstValueFrom(this.http.get<Invitation[]>(`${API}/tenants/current/invitations`)),
      ]);
      this.list.set(members);
      this.invitations.set(invitations);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected openInvite(): void {
    this.email.set('');
    this.role.set('TECHNICIAN');
    this.emailError.set(null);
    this.open({ kind: 'invite' });
  }

  protected openRevoke(invitation: Invitation): void {
    this.open({ kind: 'revoke', invitation });
  }

  protected openAccess(member: TenantMember, status: MembershipStatus): void {
    this.open({ kind: 'access', member, status });
  }

  private open(sheet: Sheet): void {
    this.returnFocus ??= document.activeElement as HTMLElement | null;
    this.sheetError.set(null);
    this.copied.set(false);
    this.sheet.set(sheet);
    setTimeout(() => this.sheetEl()?.nativeElement.focus());
  }

  protected closeSheet(): void {
    if (!this.sheet() || this.saving()) return;
    this.sheet.set(null);
    const back = this.returnFocus;
    this.returnFocus = null;
    setTimeout(() => (back?.isConnected ? back : document.getElementById('miembros-t'))?.focus());
  }

  /** Mantiene el foco dentro de la hoja con Tab. */
  protected trapFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const root = this.sheetEl()?.nativeElement;
    if (!root) return;
    const els = [...root.querySelectorAll<HTMLElement>('button, input, a[href]')].filter(
      (el) => !el.hasAttribute('disabled'),
    );
    if (!els.length) return;
    const first = els[0]!;
    const last = els[els.length - 1]!;
    if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  protected onEmail(value: string): void {
    this.email.set(value);
    this.emailError.set(null);
  }

  protected async invite(): Promise<void> {
    const email = this.email().trim().toLowerCase();
    if (!email) return this.invalidEmail('Ingresá el email de la persona.');
    if (!EMAIL_PATTERN.test(email) || email.length > 254) {
      return this.invalidEmail('Revisá el email: tiene que tener la forma nombre@dominio.com.');
    }
    await this.run(async () => {
      const link = await firstValueFrom(
        this.http.post<InvitationLink>(`${API}/tenants/current/invitations`, { email, role: this.role() }),
      );
      this.invitations.update((list) => [link.invitation, ...list]);
      this.sheet.set({ kind: 'link', link, renewed: false });
      this.notice.set(`Invitación creada para ${email}.`);
    }, (code) => {
      if (code === 'ALREADY_MEMBER') this.invalidEmail('Esa persona ya es miembro de la empresa.');
      else if (code === 'INVITATION_PENDING') {
        this.invalidEmail('Ya tiene una invitación pendiente: generá un enlace nuevo desde la lista.');
      } else if (code === 'VALIDATION_ERROR') this.invalidEmail('Revisá el email.');
      else return false;
      return true;
    });
  }

  protected async renew(invitation: Invitation): Promise<void> {
    this.returnFocus = document.activeElement as HTMLElement | null;
    this.notice.set(null);
    try {
      const link = await firstValueFrom(
        this.http.post<InvitationLink>(`${API}/tenants/current/invitations/${invitation.id}/link`, {}),
      );
      this.invitations.update((list) => list.map((i) => (i.id === invitation.id ? link.invitation : i)));
      this.open({ kind: 'link', link, renewed: true });
    } catch (error) {
      if (apiErrorCode(error) === 'INVITATION_NOT_FOUND') {
        this.notice.set('Esa invitación ya no está pendiente.');
        await this.load();
      } else {
        this.notice.set('No pudimos generar el enlace. Revisá tu conexión y volvé a intentar.');
      }
    }
  }

  protected async confirmRevoke(invitation: Invitation): Promise<void> {
    const drop = () => this.invitations.update((list) => list.filter((i) => i.id !== invitation.id));
    await this.run(async () => {
      await firstValueFrom(this.http.delete<void>(`${API}/tenants/current/invitations/${invitation.id}`));
      drop();
      this.done(`Invitación para ${invitation.email} anulada.`);
    }, (code) => {
      if (code !== 'INVITATION_NOT_FOUND') return false;
      drop();
      this.done('Esa invitación ya no estaba pendiente.');
      return true;
    });
  }

  protected async confirmAccess(member: TenantMember, status: MembershipStatus): Promise<void> {
    await this.run(async () => {
      const updated = await firstValueFrom(
        this.http.patch<TenantMember>(`${API}/tenants/current/members/${member.id}`, { status }),
      );
      this.list.update((list) => list.map((m) => (m.id === updated.id ? updated : m)));
      this.done(
        status === 'DISABLED'
          ? `${member.user.displayName} ya no puede entrar a ${this.tenant()?.name}.`
          : `${member.user.displayName} vuelve a tener acceso.`,
      );
    });
  }

  protected async copy(input: HTMLInputElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(input.value);
    } catch {
      // Sin permiso de portapapeles: queda seleccionado para copiarlo a mano.
      input.select();
      return;
    }
    this.copied.set(true);
  }

  protected async share(): Promise<void> {
    const s = this.sheet();
    if (s?.kind !== 'link') return;
    try {
      await navigator.share({
        title: `Invitación a ${this.tenant()?.name}`,
        text: `Te invito a ${this.tenant()?.name} en Ciclo. Abrí el enlace para entrar:`,
        url: this.linkUrl(),
      });
    } catch {
      // Compartir cancelado: no es un error.
    }
  }

  /** «miércoles 23/12», en la zona horaria de la empresa (el separador de `es-AR` varía según el navegador). */
  protected formatDate(iso: string): string {
    const parts = new Intl.DateTimeFormat('es-AR', {
      weekday: 'long',
      day: 'numeric',
      month: 'numeric',
      timeZone: this.tenant()?.timezone,
    }).formatToParts(new Date(iso));
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
    return `${part('weekday')} ${part('day')}/${part('month')}`;
  }

  private invalidEmail(message: string): void {
    this.emailError.set(message);
    setTimeout(() => document.getElementById('inv-email')?.focus());
  }

  private done(message: string): void {
    this.sheet.set(null);
    this.notice.set(message);
    const back = this.returnFocus;
    this.returnFocus = null;
    setTimeout(() => (back?.isConnected ? back : document.getElementById('miembros-t'))?.focus());
  }

  /** Ejecuta la acción de la hoja; `handled` resuelve los errores conocidos de la API. */
  private async run(action: () => Promise<void>, handled: (code: string | undefined) => boolean = () => false): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.sheetError.set(null);
    this.notice.set(null);
    try {
      await action();
    } catch (error) {
      if (!handled(apiErrorCode(error))) this.sheetError.set('network');
    } finally {
      this.saving.set(false);
    }
  }
}
