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
import { API } from '../../core/api/api';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { Icon } from '../../shared/ui/icon';
import { type Page, PAGE_SIZE, plural } from '../business/business';
import { listQuery, pageNumber, pageRange } from '../business/list-query';
import { LoadError, Loading } from '../business/states';
import { OrdersHeader, OrderTags, team, tenantToday } from './order-ui';
import {
  addDays,
  isStatus,
  OPEN_STATUSES,
  orderEquipment,
  orderNumber,
  relativeDay,
  serviceLabel,
  sitePlace,
  STATUS,
  STATUS_ORDER,
  whenText,
  windowText,
  type WorkOrderSummary,
} from './work-orders';

const DATE_FILTERS = [
  { value: 'hoy', label: 'Hoy' },
  { value: 'manana', label: 'Mañana' },
  { value: '7', label: 'Próximos 7 días' },
  { value: 'semana', label: 'Esta semana' },
  { value: 'anteriores', label: 'Días anteriores' },
] as const;

/** Lunes de la semana de `date` (YYYY-MM-DD), como el inicio. */
export function weekStart(date: string): string {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return addDays(date, -((day + 6) % 7));
}

/** `?tecnico=nadie`: órdenes abiertas sin técnico. */
const UNASSIGNED = 'nadie';

/**
 * Órdenes · lista (diseño Órdenes, vista «lista»): búsqueda por número,
 * cliente, teléfono o dirección, y filtros por estado, técnico y día. Las más
 * nuevas primero, de a 20. Los filtros quedan en la URL.
 */
@Component({
  selector: 'ciclo-work-orders-list-page',
  imports: [RouterLink, Icon, Loading, LoadError, OrdersHeader, OrderTags],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './work-orders-list.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-6' },
})
export class WorkOrdersListPage {
  private readonly context = inject(TenantContextService);
  private readonly today = tenantToday();
  protected readonly people = team();

  /** Query params (`?q=&estado=&tecnico=&fecha=&pagina=`). */
  readonly q = input<string>();
  readonly estado = input<string>();
  readonly tecnico = input<string>();
  readonly fecha = input<string>();
  readonly pagina = input<string>();

  protected readonly search = listQuery(this.q);
  protected readonly page = computed(() => pageNumber(this.pagina()));
  protected readonly term = computed(() => (this.q() ?? '').trim());

  protected readonly statusOptions = [
    { value: 'abiertas', label: 'Abiertas' },
    { value: 'atrasadas', label: 'Atrasadas' },
    ...STATUS_ORDER.map((s) => ({ value: s, label: STATUS[s].label })),
  ];
  protected readonly dateOptions = DATE_FILTERS;
  protected readonly unassigned = UNASSIGNED;

  protected readonly status = computed(() => {
    const v = this.estado();
    return v === 'abiertas' || v === 'atrasadas' || isStatus(v) ? v : '';
  });
  protected readonly assignee = computed(() => this.tecnico() ?? '');
  protected readonly date = computed(() => {
    const v = this.fecha();
    return DATE_FILTERS.some((f) => f.value === v) ? v! : '';
  });
  protected readonly filtered = computed(
    () => !!this.term() || !!this.status() || !!this.assignee() || !!this.date(),
  );

  protected readonly orders = httpResource<Page<WorkOrderSummary>>(() => {
    const params: Record<string, string | number | boolean> = {
      page: this.page(),
      pageSize: PAGE_SIZE,
    };
    if (this.term()) params['search'] = this.term();
    const status = this.status();
    if (status === 'abiertas') params['status'] = OPEN_STATUSES.join(',');
    else if (status === 'atrasadas') params['overdue'] = true;
    else if (status) params['status'] = status;
    if (this.assignee() === UNASSIGNED) params['unassigned'] = true;
    else if (this.assignee()) params['assigneeId'] = this.assignee();
    const today = this.today();
    switch (this.date()) {
      case 'hoy':
        Object.assign(params, { dateFrom: today, dateTo: today });
        break;
      case 'manana':
        Object.assign(params, { dateFrom: addDays(today, 1), dateTo: addDays(today, 1) });
        break;
      case '7':
        Object.assign(params, { dateFrom: today, dateTo: addDays(today, 6) });
        break;
      case 'semana':
        Object.assign(params, { dateFrom: weekStart(today), dateTo: today });
        break;
      case 'anteriores':
        params['dateTo'] = addDays(today, -1);
        break;
    }
    return { url: `${API}/work-orders`, params };
  });

  /** Mientras carga otra página o filtro, queda la anterior (sin parpadeo). */
  private readonly data = linkedSignal<
    Page<WorkOrderSummary> | undefined,
    Page<WorkOrderSummary> | undefined
  >({
    source: () => (this.orders.hasValue() ? this.orders.value() : undefined),
    computation: (page, previous) => page ?? previous?.value,
  });

  protected readonly state = computed(() => {
    if (this.orders.error()) return 'error';
    const page = this.data();
    if (!page) return 'loading';
    if (page.total === 0) return this.filtered() ? 'none' : 'empty';
    return 'rows';
  });

  protected readonly rows = computed(() => {
    const today = this.today();
    return (this.data()?.items ?? []).map((o) => ({
      id: o.id,
      number: orderNumber(o.number),
      status: o.status,
      overdue: o.overdue,
      priority: o.priority,
      customer: o.site.customer.displayName,
      place: sitePlace(o.site),
      service: serviceLabel(o.serviceType),
      equipment: orderEquipment(o.equipment),
      hasEquipment: !!o.equipment,
      day: o.scheduledDate ? relativeDay(o.scheduledDate, today) : 'Sin fecha',
      window: o.scheduledDate ? windowText(o.windowStart, o.windowEnd) : '',
      when: whenText(o, today),
      hasDate: !!o.scheduledDate,
      assignee: o.assignee?.displayName ?? 'Sin asignar',
      hasAssignee: !!o.assignee,
    }));
  });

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

  /** Filtros activos como chips que se pueden quitar. */
  protected readonly chips = computed(() => {
    const list: { key: string; label: string }[] = [];
    const s = this.status();
    if (s)
      list.push({ key: 'estado', label: this.statusOptions.find((o) => o.value === s)!.label });
    const a = this.assignee();
    if (a) {
      const person = this.people.assignable().find((p) => p.id === a);
      list.push({
        key: 'tecnico',
        label: a === UNASSIGNED ? 'Sin asignar' : (person?.name ?? 'Técnico'),
      });
    }
    const d = this.date();
    if (d) list.push({ key: 'fecha', label: DATE_FILTERS.find((f) => f.value === d)!.label });
    return list;
  });

  protected readonly countText = computed(() => {
    const total = this.paging()?.total ?? 0;
    return plural(total, 'orden', 'órdenes') + (this.term() ? ` para «${this.term()}»` : '');
  });

  protected link(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', 'ordenes', ...path];
  }

  protected setFilter(key: string, value: string): void {
    this.search.set({ [key]: value || null, pagina: null });
  }

  protected clearAll(): void {
    this.search.clear({ estado: null, tecnico: null, fecha: null });
  }
}
