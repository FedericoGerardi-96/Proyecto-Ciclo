import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API, type MembershipStatus, ROLE_LABEL, type TenantMember } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { initials } from '../../core/theme/theme.service';
import { Icon, type IconName } from '../../shared/ui/icon';
import { RoleIcon } from '../../shared/ui/role-icon';

const STATUS: Record<MembershipStatus, { label: string; icon: IconName; tone: string }> = {
  ACTIVE: { label: 'Activo', icon: 'check', tone: 'border-success-line bg-success-bg text-success' },
  INVITED: { label: 'Invitado', icon: 'clock', tone: 'border-info-line bg-info-bg text-info' },
  DISABLED: { label: 'Deshabilitado', icon: 'ban', tone: 'border-[#C3C9D0] bg-surface-muted text-[#4A525C]' },
};

/**
 * Miembros de la empresa (artboards AppDeskMiembros / AppMovilMiembros):
 * tabla en escritorio, tarjetas en celular. Solo lectura por ahora: las
 * invitaciones y los cambios de rol llegan más adelante.
 */
@Component({
  selector: 'ciclo-members-page',
  imports: [Icon, RoleIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './members.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-7' },
})
export class MembersPage {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  protected readonly tenant = inject(TenantContextService).tenant;

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  private readonly list = signal<TenantMember[]>([]);

  protected readonly members = computed(() => {
    const myId = this.session.me()?.user.id;
    return this.list().map((m) => ({
      ...m,
      initials: initials(m.user.displayName),
      isMe: m.user.id === myId,
      roleLabel: ROLE_LABEL[m.role],
      badge: STATUS[m.status],
      invited: m.status === 'INVITED',
    }));
  });

  protected readonly summary = computed(() => {
    const total = this.list().length;
    const invited = this.list().filter((m) => m.status === 'INVITED').length;
    const people = total === 1 ? '1 persona' : `${total} personas`;
    if (invited > 0) return `${people}, ${invited} con la invitación pendiente.`;
    const allActive = this.list().every((m) => m.status === 'ACTIVE');
    if (!allActive) return `${people}.`;
    return total === 1 ? `${people}, activa.` : `${people}, todas activas.`;
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.list.set(await firstValueFrom(this.http.get<TenantMember[]>(`${API}/tenants/current/members`)));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
