import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { API } from '../../../core/api/api';
import { TenantContextService } from '../../../core/tenant/tenant-context.service';
import { Icon } from '../../../shared/ui/icon';
import {
  addressLine1,
  addressLine2,
  brandAndModel,
  type Customer,
  customerIcon,
  customerTypeLabel,
  type EquipmentSummary,
  equipmentType,
  isNotFound,
  type Page,
  plural,
  siteTitle,
  telHref,
} from '../business';
import { type Crumb, Crumbs } from '../crumbs';
import { LoadError, Loading, NotFound } from '../states';

/** Equipos que se muestran en la ficha (alcanza para cualquier cliente de una pyme). */
const EQUIPMENT_LIMIT = 100;

/**
 * Ficha del cliente (diseño Gestión, vista «cliente»): datos de contacto,
 * observaciones y sus sedes con los equipos de cada una.
 */
@Component({
  selector: 'ciclo-customer-page',
  imports: [RouterLink, Icon, Crumbs, Loading, LoadError, NotFound],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-6' },
})
export class CustomerPage {
  private readonly context = inject(TenantContextService);

  readonly customerId = input.required<string>();

  protected readonly customer = httpResource<Customer>(
    () => `${API}/customers/${this.customerId()}`,
  );
  protected readonly equipment = httpResource<Page<EquipmentSummary>>(() => ({
    url: `${API}/equipment`,
    params: { customerId: this.customerId(), pageSize: EQUIPMENT_LIMIT },
  }));

  protected readonly state = computed(() => {
    const error = this.customer.error() ?? this.equipment.error();
    if (error) {
      return isNotFound(error) ? 'not-found' : 'error';
    }
    return this.customer.hasValue() && this.equipment.hasValue() ? 'ready' : 'loading';
  });

  protected readonly view = computed(() => {
    if (!this.customer.hasValue() || !this.equipment.hasValue()) return null;
    const c = this.customer.value();
    const items = this.equipment.value().items;
    return {
      ...c,
      typeLabel: customerTypeLabel(c.type),
      icon: customerIcon(c.type),
      sitesText: plural(c.sites.length, 'sede', 'sedes'),
      phoneHref: c.contactPhone ? telHref(c.contactPhone) : null,
      sites: c.sites.map((s) => {
        const list = items.filter((e) => e.site.id === s.id);
        return {
          ...s,
          title: siteTitle(s),
          line1: addressLine1(s),
          line2: addressLine2(s),
          countText: plural(s.equipmentCount, 'equipo', 'equipos', 'Sin equipos'),
          equipment: list.map((e) => ({
            id: e.id,
            type: equipmentType(e.type).label,
            icon: equipmentType(e.type).icon,
            brand: brandAndModel(e),
            location: e.location,
          })),
        };
      }),
    };
  });

  protected readonly crumbs = computed<Crumb[]>(() => [
    { label: 'Clientes', link: this.base('clientes') },
    { label: this.view()?.displayName ?? 'Cliente' },
  ]);

  protected base(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', ...path];
  }

  protected reload(): void {
    this.customer.reload();
    this.equipment.reload();
  }
}
