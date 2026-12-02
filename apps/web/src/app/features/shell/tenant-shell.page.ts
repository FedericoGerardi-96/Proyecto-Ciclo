import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { apiErrorCode, ROLE_LABEL } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { initials } from '../../core/theme/theme.service';
import { CicloLogo } from '../../shared/ui/ciclo-logo';
import { RoleIcon } from '../../shared/ui/role-icon';

type ShellState = 'loading' | 'ready' | 'not-found' | 'suspended' | 'error';

/**
 * Espacio de trabajo de una empresa (`/:slug`). Al entrar aplica su marca;
 * al salir vuelve la marca neutra de Ciclo. Estructura mínima del Hito 1:
 * la navegación por rol completa llega con las pantallas de marca y miembros.
 */
@Component({
  selector: 'ciclo-tenant-shell-page',
  imports: [RouterLink, CicloLogo, RoleIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tenant-shell.page.html',
})
export class TenantShellPage {
  private readonly session = inject(SessionService);
  private readonly context = inject(TenantContextService);
  private readonly router = inject(Router);
  private readonly title = inject(Title);

  readonly slug = input.required<string>();

  protected readonly state = signal<ShellState>('loading');
  protected readonly tenant = this.context.tenant;
  protected readonly me = this.session.me;
  protected readonly firstName = computed(() => this.me()?.user.displayName.split(' ')[0] ?? '');
  protected readonly initials = computed(() => initials(this.tenant()?.name ?? ''));
  protected readonly roleLabel = computed(() => {
    const role = this.tenant()?.role;
    return role ? ROLE_LABEL[role] : '';
  });
  protected readonly canSwitch = computed(() => (this.me()?.memberships.length ?? 0) > 1);

  constructor() {
    // Solo depende del slug: cambiar de empresa en la URL vuelve a entrar.
    effect(() => {
      const slug = this.slug();
      untracked(() => void this.enter(slug));
    });
    inject(DestroyRef).onDestroy(() => this.context.leave());
  }

  private async enter(slug: string): Promise<void> {
    this.state.set('loading');
    const known = this.session.me()?.memberships.some((m) => m.tenant.slug === slug);
    if (!known) {
      // Igual que la API: una empresa ajena y una inexistente se ven idénticas.
      this.context.leave();
      this.state.set('not-found');
      return;
    }
    try {
      const tenant = await this.context.enter(slug);
      this.title.setTitle(`${tenant.name} · Ciclo`);
      this.state.set('ready');
    } catch (error) {
      const code = apiErrorCode(error);
      if (code === 'TENANT_NOT_FOUND') this.state.set('not-found');
      else if (code === 'TENANT_SUSPENDED') this.state.set('suspended');
      else if (error instanceof HttpErrorResponse && error.status === 401) return; // lo maneja el interceptor
      else this.state.set('error');
    }
  }

  protected retry(): void {
    void this.enter(this.slug());
  }

  async logout(): Promise<void> {
    try {
      await this.session.logout();
    } finally {
      await this.router.navigateByUrl('/login');
    }
  }
}
