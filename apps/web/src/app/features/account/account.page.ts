import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ROLE_LABEL } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { initials } from '../../core/theme/theme.service';
import { Icon } from '../../shared/ui/icon';
import { navFor } from '../shell/navigation';

/**
 * «Más» (gestión) o «Cuenta» (técnico) en celular (artboards AppMovilCuenta y
 * GMasMovil): las secciones que no entran en la barra inferior y la cuenta.
 * En escritorio la cuenta vive en el menú de usuario del encabezado.
 */
@Component({
  selector: 'ciclo-account-page',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './account.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-7' },
})
export class AccountPage {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  protected readonly tenant = inject(TenantContextService).tenant;
  protected readonly me = this.session.me;

  protected readonly isManager = computed(() => this.tenant()?.role !== 'TECHNICIAN');
  protected readonly links = computed(() => {
    const role = this.tenant()?.role;
    return role ? navFor(role).filter((item) => !item.mobileBar) : [];
  });
  protected readonly userInitials = computed(() => initials(this.me()?.user.displayName ?? ''));
  protected readonly tenantInitials = computed(() => initials(this.tenant()?.name ?? ''));
  protected readonly roleLabel = computed(() => ROLE_LABEL[this.tenant()?.role ?? 'TECHNICIAN']);
  protected readonly canSwitch = computed(() => (this.me()?.memberships.length ?? 0) > 1);

  async logout(): Promise<void> {
    try {
      await this.session.logout();
    } finally {
      await this.router.navigateByUrl('/login');
    }
  }
}
