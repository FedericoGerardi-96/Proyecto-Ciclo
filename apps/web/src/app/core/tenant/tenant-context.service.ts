import { HttpClient, type HttpInterceptorFn } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API, type CurrentTenant } from '../api/api';
import { ThemeService } from '../theme/theme.service';
import { TenantLogoService } from './tenant-logo.service';

/** Rutas de la API que no operan dentro de una empresa. */
const GLOBAL_ROUTES = [`${API}/auth/`, `${API}/me`, `${API}/health/`, `${API}/invitations/`];

/**
 * Empresa activa: la elegida en la URL (`/:slug`). La API la verifica en cada
 * request contra una membresía activa (ADR-004); acá solo se recuerda cuál es
 * para mandarla en el header `X-Tenant` y aplicar su marca.
 */
@Injectable({ providedIn: 'root' })
export class TenantContextService {
  private readonly http = inject(HttpClient);
  private readonly theme = inject(ThemeService);
  private readonly logo = inject(TenantLogoService);

  private readonly slugState = signal<string | null>(null);
  private readonly tenantState = signal<CurrentTenant | null>(null);

  readonly slug = this.slugState.asReadonly();
  readonly tenant = this.tenantState.asReadonly();

  /** Entra a una empresa: carga sus datos y aplica su marca. */
  async enter(slug: string): Promise<CurrentTenant> {
    this.slugState.set(slug);
    try {
      const tenant = await firstValueFrom(this.http.get<CurrentTenant>(`${API}/tenants/current`));
      this.applyTenant(tenant);
      return tenant;
    } catch (error) {
      this.leave();
      throw error;
    }
  }

  /** Datos actualizados de la empresa activa (p. ej. tras guardar la marca). */
  replace(tenant: CurrentTenant): void {
    if (tenant.slug !== this.slugState()) return;
    this.applyTenant(tenant);
  }

  private applyTenant(tenant: CurrentTenant): void {
    this.tenantState.set(tenant);
    this.theme.apply(tenant.settings.primaryColor, tenant.settings.primaryContrastColor);
    // El logo llega después: la pantalla no lo espera.
    void this.logo.show(tenant.slug, tenant.settings.logoVersion);
  }

  /** Sale de la empresa: vuelve la marca neutra de Ciclo. */
  leave(): void {
    this.slugState.set(null);
    this.tenantState.set(null);
    this.theme.reset();
    this.logo.clear();
  }
}

/** Agrega `X-Tenant` a los requests de negocio mientras haya una empresa activa. */
export const tenantHeaderInterceptor: HttpInterceptorFn = (req, next) => {
  const slug = inject(TenantContextService).slug();
  const isBusiness = req.url.startsWith(`${API}/`) && !GLOBAL_ROUTES.some((route) => req.url.startsWith(route));
  return slug && isBusiness ? next(req.clone({ setHeaders: { 'X-Tenant': slug } })) : next(req);
};
