import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { API } from '../../../core/api/api';
import { TenantContextService } from '../../../core/tenant/tenant-context.service';
import { Icon } from '../../../shared/ui/icon';
import {
  addressLine1,
  addressLine2,
  brandAndModel,
  type EquipmentSummary,
  equipmentType,
  formatCapacity,
  isNotFound,
  type Page,
  shortAddress,
  type SiteDetail,
  siteTitle,
} from '../business';
import { type Crumb, Crumbs } from '../crumbs';
import { LoadError, Loading, NotFound } from '../states';

/**
 * Ficha de la sede (diseño Gestión, vista «sede»): dirección e indicaciones de
 * acceso bien visibles (las usa el técnico), el cliente y sus equipos.
 */
@Component({
  selector: 'ciclo-site-page',
  imports: [RouterLink, Icon, Crumbs, Loading, LoadError, NotFound],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './site.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-6' },
})
export class SitePage {
  private readonly context = inject(TenantContextService);

  readonly customerId = input.required<string>();
  readonly siteId = input.required<string>();

  protected readonly site = httpResource<SiteDetail>(() => `${API}/sites/${this.siteId()}`);
  protected readonly equipment = httpResource<Page<EquipmentSummary>>(() => ({
    url: `${API}/equipment`,
    params: { siteId: this.siteId(), pageSize: 100 },
  }));
  protected readonly copied = signal(false);

  protected readonly state = computed(() => {
    const error = this.site.error() ?? this.equipment.error();
    if (error) return isNotFound(error) ? 'not-found' : 'error';
    return this.site.hasValue() && this.equipment.hasValue() ? 'ready' : 'loading';
  });

  protected readonly view = computed(() => {
    if (!this.site.hasValue() || !this.equipment.hasValue()) return null;
    const s = this.site.value();
    return {
      ...s,
      title: siteTitle(s),
      line1: addressLine1(s),
      line2: addressLine2(s),
      mapUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${shortAddress(s)}, Argentina`)}`,
      equipment: this.equipment.value().items.map((e) => ({
        id: e.id,
        type: equipmentType(e.type).label,
        icon: equipmentType(e.type).icon,
        brand: brandAndModel(e) || 'Sin marca ni modelo',
        hasBrand: !!brandAndModel(e),
        location: e.location || 'Sin ubicación',
        capacity: formatCapacity(e.capacity) ?? 'Sin dato',
      })),
    };
  });

  protected readonly crumbs = computed<Crumb[]>(() => {
    const s = this.site.hasValue() ? this.site.value() : null;
    return [
      { label: 'Clientes', link: this.base('clientes') },
      {
        label: s?.customer.displayName ?? 'Cliente',
        link: this.base('clientes', this.customerId()),
      },
      { label: s ? siteTitle(s) : 'Sede' },
    ];
  });

  protected base(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', ...path];
  }

  protected reload(): void {
    this.site.reload();
    this.equipment.reload();
  }

  protected async copy(): Promise<void> {
    const v = this.view();
    if (!v) return;
    try {
      await navigator.clipboard.writeText(`${v.line1}, ${v.line2}`);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 3000);
    } catch {
      // Sin permiso de portapapeles: la dirección igual está a la vista para copiarla a mano.
    }
  }
}
