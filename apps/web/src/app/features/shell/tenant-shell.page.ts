import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { type ActivatedRouteSnapshot, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { apiErrorCode, type Role, ROLE_LABEL } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { PageTitleStrategy } from '../../core/tenant/page-title.strategy';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { TenantLogoService } from '../../core/tenant/tenant-logo.service';
import { initials } from '../../core/theme/theme.service';
import { CicloLogo } from '../../shared/ui/ciclo-logo';
import { Icon } from '../../shared/ui/icon';
import { FlashService } from './flash.service';
import { MANAGERS, navFor, ROUTE_FOCUS, ROUTE_ROLES } from './navigation';

type ShellState = 'loading' | 'ready' | 'not-found' | 'suspended' | 'error';

function pathOf(url: string): string {
  return url.split(/[?#]/)[0]!;
}

/**
 * Espacio de trabajo de una empresa (`/:slug`), diseño «Estructura e inicio»:
 * encabezado con la marca de la empresa, navegación por rol (lateral en
 * escritorio, barra inferior en celular) y la sección activa.
 *
 * Al entrar aplica la marca de la empresa; al salir vuelve la de Ciclo.
 * Si el rol no puede ver la sección, muestra «Sin permiso» (la API igual
 * rechazaría los datos: esto evita una pantalla rota).
 */
@Component({
  selector: 'ciclo-tenant-shell-page',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, CicloLogo, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tenant-shell.page.html',
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'closeMenu(true)',
  },
})
export class TenantShellPage {
  private readonly session = inject(SessionService);
  private readonly context = inject(TenantContextService);
  private readonly router = inject(Router);
  private readonly pageTitle = inject(PageTitleStrategy);
  protected readonly flash = inject(FlashService);

  readonly slug = input.required<string>();

  private readonly userMenu = viewChild<ElementRef<HTMLElement>>('userMenu');
  private readonly userMenuButton = viewChild<ElementRef<HTMLButtonElement>>('userMenuButton');

  private readonly main = viewChild<ElementRef<HTMLElement>>('main');

  protected readonly state = signal<ShellState>('loading');
  protected readonly menuOpen = signal(false);
  /** Pantalla a la que se acaba de llegar, para lectores de pantalla. */
  protected readonly arrived = computed(() => (this.moved() ? this.pageTitle.section() : ''));
  /** Al entrar no se avisa: el navegador ya lee el título. */
  private readonly moved = signal(false);
  protected readonly tenant = this.context.tenant;
  protected readonly logoUrl = inject(TenantLogoService).url;
  protected readonly me = this.session.me;
  protected readonly initials = computed(() => initials(this.tenant()?.name ?? ''));
  protected readonly userInitials = computed(() => initials(this.me()?.user.displayName ?? ''));
  protected readonly roleLabel = computed(() => {
    const role = this.tenant()?.role;
    return role ? ROLE_LABEL[role] : '';
  });
  protected readonly canSwitch = computed(() => (this.me()?.memberships.length ?? 0) > 1);

  protected readonly nav = computed(() => {
    const role = this.tenant()?.role;
    return role ? navFor(role) : [];
  });
  protected readonly isManager = computed(() => MANAGERS.includes(this.tenant()?.role ?? 'TECHNICIAN'));
  protected readonly mobileNav = computed(() => this.nav().filter((item) => item.mobileBar));

  /** URL y roles de la sección activa (se recalculan en cada navegación). */
  private readonly navigation = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      startWith(null),
      map(() => ({ url: this.router.url, roles: this.sectionRoles(), focus: this.isFocus() })),
    ),
    { requireSync: true },
  );

  protected readonly allowed = computed(() => {
    const roles = this.navigation().roles;
    const role = this.tenant()?.role;
    return !roles || (role !== undefined && roles.includes(role));
  });

  /** Pantalla de trabajo: sin barra inferior en celular. */
  protected readonly focus = computed(() => this.navigation().focus);

  /** «Más»/«Cuenta» en celular: activo también en las secciones que agrupa. */
  protected readonly moreActive = computed(() => {
    const section = this.navigation().url.split('?')[0]!.split('/')[2] ?? '';
    return ['cuenta', 'miembros', 'configuracion'].includes(section);
  });

  constructor() {
    // Solo depende del slug: cambiar de empresa en la URL vuelve a entrar.
    effect(() => {
      const slug = this.slug();
      untracked(() => void this.enter(slug));
    });
    inject(DestroyRef).onDestroy(() => this.context.leave());

    // Cambiar de pantalla no recarga la página: sin esto, el foco se pierde y
    // un lector de pantalla no se entera. Filtrar o cambiar de pestaña (solo
    // cambian los parámetros) no mueve el foco.
    let path = pathOf(this.router.url);
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        const next = pathOf(event.urlAfterRedirects);
        if (next === path) return;
        path = next;
        this.moved.set(true);
        // La pantalla nueva pudo haber puesto el foco en un campo propio.
        const main = this.main()?.nativeElement;
        if (main && !main.contains(document.activeElement)) main.focus({ preventScroll: true });
      });
  }

  /** `data.roles` de la ruta activa más profunda (el estado del router ya está armado al crear el shell). */
  private sectionRoles(): Role[] | undefined {
    let roles: Role[] | undefined;
    let route: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
    while (route) {
      roles = (route.data[ROUTE_ROLES] as Role[] | undefined) ?? roles;
      route = route.firstChild;
    }
    return roles;
  }

  private isFocus(): boolean {
    let route: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
    while (route) {
      if (route.data[ROUTE_FOCUS]) return true;
      route = route.firstChild;
    }
    return false;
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
      await this.context.enter(slug);
      this.state.set('ready');
    } catch (error) {
      const code = apiErrorCode(error);
      if (code === 'TENANT_NOT_FOUND') this.state.set('not-found');
      else if (code === 'TENANT_SUSPENDED') this.state.set('suspended');
      else if (error instanceof HttpErrorResponse && error.status === 401) return; // lo maneja el interceptor
      else this.state.set('error');
    }
  }

  protected skipToContent(event: Event): void {
    event.preventDefault();
    this.main()?.nativeElement.focus();
  }

  protected retry(): void {
    void this.enter(this.slug());
  }

  protected toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  /** Cierra el menú de usuario; con Escape devuelve el foco al botón. */
  protected closeMenu(restoreFocus = false): void {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    if (restoreFocus) this.userMenuButton()?.nativeElement.focus();
  }

  protected onDocumentClick(event: MouseEvent): void {
    const menu = this.userMenu()?.nativeElement;
    if (menu && event.target instanceof Node && !menu.contains(event.target)) this.closeMenu();
  }

  async logout(): Promise<void> {
    this.menuOpen.set(false);
    try {
      await this.session.logout();
    } finally {
      await this.router.navigateByUrl('/login');
    }
  }
}
