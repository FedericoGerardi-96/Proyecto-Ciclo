import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ROLE_LABEL } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { initials, safeBrand } from '../../core/theme/theme.service';
import { CicloLogo } from '../../shared/ui/ciclo-logo';
import { RoleIcon } from '../../shared/ui/role-icon';

/**
 * Elegir con qué empresa trabajar (artboard AccesoDeskElegir). La página usa
 * la marca neutra de Ciclo; solo el distintivo de cada empresa lleva su color.
 */
@Component({
  selector: 'ciclo-company-picker-page',
  imports: [RouterLink, CicloLogo, RoleIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './company-picker.page.html',
})
export class CompanyPickerPage {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  protected readonly loggingOut = signal(false);
  protected readonly me = this.session.me;
  protected readonly firstName = computed(() => this.me()?.user.displayName.split(' ')[0] ?? '');
  protected readonly companies = computed(() =>
    (this.me()?.memberships ?? []).map((m) => ({
      slug: m.tenant.slug,
      name: m.tenant.name,
      initials: initials(m.tenant.name),
      // Cada tarjeta muestra el color de su empresa (validado: nunca CSS arbitrario).
      brand: safeBrand(m.tenant.primaryColor, m.tenant.primaryContrastColor),
      role: m.role,
      roleLabel: ROLE_LABEL[m.role],
      suspended: m.tenant.status !== 'ACTIVE',
    })),
  );

  async logout(): Promise<void> {
    this.loggingOut.set(true);
    try {
      await this.session.logout();
    } finally {
      await this.router.navigateByUrl('/login');
    }
  }
}
