import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { API } from '../../../core/api/api';
import { TenantContextService } from '../../../core/tenant/tenant-context.service';
import { Icon } from '../../../shared/ui/icon';
import {
  brandAndModel,
  EQUIPMENT_TYPES,
  type EquipmentSummary,
  equipmentType,
  formatCapacity,
  isEquipmentType,
  type Page,
  PAGE_SIZE,
  plural,
  shortAddress,
} from '../business';
import { listQuery, pageNumber, pageRange } from '../list-query';
import { LoadError, Loading } from '../states';

/**
 * Equipos · listado (diseño Gestión, vista «equipos»): busca por marca,
 * modelo, serie, ubicación, cliente o dirección, con filtro por tipo. Los
 * últimos cargados primero.
 */
@Component({
  selector: 'ciclo-equipment-list-page',
  imports: [RouterLink, Icon, Loading, LoadError],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './equipment-list.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-6' },
})
export class EquipmentListPage {
  protected readonly tenant = inject(TenantContextService).tenant;

  /** Query params (`?q=&tipo=&pagina=`). */
  readonly q = input<string>();
  readonly tipo = input<string>();
  readonly pagina = input<string>();

  protected readonly types = EQUIPMENT_TYPES;
  protected readonly search = listQuery(this.q);
  protected readonly page = computed(() => pageNumber(this.pagina()));
  protected readonly term = computed(() => (this.q() ?? '').trim());
  protected readonly type = computed(() => {
    const t = this.tipo();
    return isEquipmentType(t) ? t : null;
  });
  protected readonly typeLabel = computed(() => {
    const t = this.type();
    return t ? equipmentType(t).label : '';
  });
  protected readonly filtered = computed(() => !!this.term() || !!this.type());

  protected readonly equipment = httpResource<Page<EquipmentSummary>>(() => ({
    url: `${API}/equipment`,
    params: {
      page: this.page(),
      pageSize: PAGE_SIZE,
      ...(this.term() ? { search: this.term() } : {}),
      ...(this.type() ? { type: this.type()! } : {}),
    },
  }));

  private readonly data = linkedSignal<
    Page<EquipmentSummary> | undefined,
    Page<EquipmentSummary> | undefined
  >({
    source: () => (this.equipment.hasValue() ? this.equipment.value() : undefined),
    computation: (page, previous) => page ?? previous?.value,
  });

  protected readonly allTotal = linkedSignal<number | null, number | null>({
    source: () =>
      this.equipment.hasValue() && !this.filtered() ? this.equipment.value().total : null,
    computation: (total, previous) => total ?? previous?.value ?? null,
  });

  protected readonly state = computed(() => {
    if (this.equipment.error()) return 'error';
    const page = this.data();
    if (!page) return 'loading';
    if (page.total === 0) return this.filtered() ? 'none' : 'empty';
    return 'rows';
  });

  protected readonly rows = computed(() =>
    (this.data()?.items ?? []).map((e) => {
      const brand = brandAndModel(e);
      const capacity = formatCapacity(e.capacity);
      return {
        id: e.id,
        type: equipmentType(e.type).label,
        icon: equipmentType(e.type).icon,
        brand: brand || 'Sin marca ni modelo',
        hasBrand: !!brand,
        capacity: capacity ?? 'Sin dato',
        hasCapacity: !!capacity,
        location: e.location ?? 'Sin ubicación',
        hasLocation: !!e.location,
        customer: e.site.customer.displayName,
        address: shortAddress(e.site),
      };
    }),
  );

  protected readonly paging = computed(() => {
    const data = this.data();
    if (!data) return null;
    const { page, pageSize, total, items } = data;
    return {
      range: pageRange(page, pageSize, items.length, total),
      total,
      prev: page > 1 ? String(page - 1) : null,
      next: page * pageSize < total ? String(page + 1) : null,
    };
  });

  protected readonly countText = computed(() => {
    if (!this.filtered()) return 'Los últimos cargados primero';
    const total = this.paging()?.total ?? 0;
    return (
      plural(total, 'resultado', 'resultados') +
      (this.term() ? ` para «${this.term()}»` : '') +
      (this.type() ? ` · tipo ${this.typeLabel()}` : '')
    );
  });

  protected readonly noneTitle = computed(
    () =>
      'No encontramos equipos' +
      (this.term() ? ` para «${this.term()}»` : '') +
      (this.type() ? ` de tipo ${this.typeLabel()}` : ''),
  );

  protected link(...path: string[]): string[] {
    return ['/', this.tenant()?.slug ?? '', 'equipos', ...path];
  }

  protected setType(value: string): void {
    this.search.set({ tipo: value || null, pagina: null });
  }

  protected clearAll(): void {
    this.search.clear({ tipo: null });
  }
}
