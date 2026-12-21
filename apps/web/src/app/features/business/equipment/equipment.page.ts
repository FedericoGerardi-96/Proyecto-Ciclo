import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { API } from '../../../core/api/api';
import { TenantContextService } from '../../../core/tenant/tenant-context.service';
import { Icon } from '../../../shared/ui/icon';
import {
  addressLine1,
  addressLine2,
  type Customer,
  customerIcon,
  type Equipment,
  equipmentTitle,
  equipmentType,
  formatCapacity,
  isNotFound,
  type Page,
  siteTitle,
  telHref,
} from '../business';
import { type Crumb, Crumbs } from '../crumbs';
import { LoadError, Loading, NotFound } from '../states';
import { EquipmentMaintenanceCard } from '../../maintenance/equipment-maintenance';
import { OrderTags, tenantToday } from '../../work-orders/order-ui';
import {
  type EquipmentHistoryItem,
  momentText,
  orderNumber,
  relativeDay,
  serviceLabel,
} from '../../work-orders/work-orders';

/**
 * Ficha del equipo (diseño Gestión, vista «equipo»): datos de placa (lo que
 * falta se ve como «Sin dato», sin que parezca un error), dónde está y el
 * historial de servicio: sus órdenes, las más nuevas primero (Hito 3). Con
 * el próximo mantenimiento sugerido (Hito 4).
 */
@Component({
  selector: 'ciclo-equipment-page',
  imports: [
    RouterLink,
    Icon,
    Crumbs,
    Loading,
    LoadError,
    NotFound,
    OrderTags,
    EquipmentMaintenanceCard,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './equipment.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-6' },
})
export class EquipmentPage {
  private readonly context = inject(TenantContextService);

  readonly equipmentId = input.required<string>();

  protected readonly equipment = httpResource<Equipment>(
    () => `${API}/equipment/${this.equipmentId()}`,
  );
  /** El cliente trae la sede completa (indicaciones de acceso) y el teléfono. */
  protected readonly customer = httpResource<Customer>(() =>
    this.equipment.hasValue()
      ? `${API}/customers/${this.equipment.value().site.customer.id}`
      : undefined,
  );

  /** Historial de servicio: las últimas 20 órdenes del equipo. */
  protected readonly history = httpResource<Page<EquipmentHistoryItem>>(() => ({
    url: `${API}/equipment/${this.equipmentId()}/history`,
    params: { pageSize: 20 },
  }));
  private readonly today = tenantToday();

  protected readonly historyItems = computed(() => {
    if (!this.history.hasValue()) return [];
    const tz = this.context.tenant()?.timezone;
    return this.history.value().items.map((o) => ({
      id: o.id,
      number: orderNumber(o.number),
      title: serviceLabel(o.serviceType),
      status: o.status,
      priority: o.priority,
      // Atrasada: agendada para un día que ya pasó y nadie la empezó.
      overdue: o.status === 'SCHEDULED' && !!o.scheduledDate && o.scheduledDate < this.today(),
      when: o.completedAt
        ? `Finalizada ${momentText(o.completedAt, tz, this.today())}`
        : o.scheduledDate
          ? relativeDay(o.scheduledDate, this.today())
          : 'Sin fecha',
      assignee: o.assignee?.displayName ?? null,
      text: o.status === 'COMPLETED' ? (o.resultSummary ?? o.description) : o.description,
      reason: o.status === 'CANCELLED' ? o.statusReason : null,
      materials: o.materials
        .map((m) => (m.quantity ? `${m.quantity} × ${m.description}` : m.description))
        .join(' · '),
    }));
  });
  protected readonly historyMore = computed(() =>
    this.history.hasValue() ? this.history.value().total > this.history.value().items.length : false,
  );

  protected readonly state = computed(() => {
    const error = this.equipment.error() ?? this.customer.error();
    if (error) return isNotFound(this.equipment.error()) ? 'not-found' : 'error';
    return this.equipment.hasValue() && this.customer.hasValue() ? 'ready' : 'loading';
  });

  protected readonly view = computed(() => {
    if (!this.equipment.hasValue() || !this.customer.hasValue()) return null;
    const e = this.equipment.value();
    const c = this.customer.value();
    const site = c.sites.find((s) => s.id === e.site.id) ?? {
      ...e.site,
      province: null,
      postalCode: null,
      accessNotes: null,
    };
    const type = equipmentType(e.type);
    const created = new Intl.DateTimeFormat('es-AR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: this.context.tenant()?.timezone,
    }).format(new Date(e.createdAt));
    return {
      id: e.id,
      title: equipmentTitle(e),
      icon: type.icon,
      subtitle: `${e.location ? `${e.location} · ` : ''}${siteTitle(site)} de ${c.displayName}`,
      data: [
        { label: 'Tipo', value: type.label },
        { label: 'Marca', value: e.brand },
        { label: 'Modelo', value: e.model },
        { label: 'Número de serie', value: e.serialNumber, mono: true },
        { label: 'Capacidad', value: formatCapacity(e.capacity) },
        { label: 'Ubicación', value: e.location },
        { label: 'Observaciones', value: e.notes, full: true },
      ],
      created,
      site: {
        id: site.id,
        title: siteTitle(site),
        line1: addressLine1(site),
        line2: addressLine2(site),
        accessNotes: site.accessNotes,
      },
      customer: {
        id: c.id,
        name: c.displayName,
        icon: customerIcon(c.type),
        detail:
          c.type === 'PERSON'
            ? 'Cliente · persona'
            : `Cliente · negocio${c.contactName ? ` · ${c.contactName}` : ''}`,
        phone: c.contactPhone,
        phoneHref: c.contactPhone ? telHref(c.contactPhone) : null,
      },
    };
  });

  protected readonly crumbs = computed<Crumb[]>(() => [
    { label: 'Equipos', link: this.base('equipos') },
    { label: this.equipment.hasValue() ? equipmentTitle(this.equipment.value()) : 'Equipo' },
  ]);

  protected base(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', ...path];
  }

  protected reload(): void {
    if (this.equipment.error()) this.equipment.reload();
    else this.customer.reload();
  }
}
