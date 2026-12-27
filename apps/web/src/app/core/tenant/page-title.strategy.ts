import { effect, Injectable, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { type RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TenantContextService } from './tenant-context.service';

/**
 * Título de la pestaña: la sección y dónde está («Órdenes · ClimaSur
 * Servicios»; fuera de una empresa, «Iniciar sesión · Ciclo»). Es lo primero
 * que lee un lector de pantalla, así que cada pantalla tiene el suyo.
 */
@Injectable({ providedIn: 'root' })
export class PageTitleStrategy extends TitleStrategy {
  private readonly sectionState = signal('');
  /** Nombre de la pantalla actual, según el `title` de su ruta. */
  readonly section = this.sectionState.asReadonly();

  constructor() {
    super();
    const title = inject(Title);
    const context = inject(TenantContextService);
    effect(() => {
      const place = context.tenant()?.name ?? 'Ciclo';
      const section = this.section();
      title.setTitle(section ? `${section} · ${place}` : place);
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.sectionState.set(this.buildTitle(snapshot) ?? '');
  }
}
