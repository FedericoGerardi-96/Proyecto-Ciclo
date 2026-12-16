import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { API } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { Icon } from '../../shared/ui/icon';
import type { CustomerSummary, Page } from '../business/business';
import { LoadError } from '../business/states';
import { OrderTags, tenantToday } from './order-ui';
import {
  capitalize,
  dayLong,
  orderEquipment,
  orderNumber,
  serviceLabel,
  sitePlace,
  whenText,
  windowText,
  type WorkOrderSummary,
} from './work-orders';

const ATTENTION_PAGE = 20;

/**
 * Inicio de la oficina (diseño Órdenes, vista «inicio»): lo que necesita
 * atención (atrasadas, esperando al cliente, en pausa), las visitas de hoy y
 * las órdenes sin agendar. Sin órdenes, los primeros pasos.
 */
@Component({
  selector: 'ciclo-manager-home',
  imports: [RouterLink, Icon, LoadError, OrderTags],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './manager-home.html',
  host: { class: 'contents' },
})
export class ManagerHome {
  private readonly context = inject(TenantContextService);
  private readonly session = inject(SessionService);
  private readonly today = tenantToday();

  protected readonly firstName = computed(
    () => this.session.me()?.user.displayName.split(' ')[0] ?? '',
  );
  protected readonly todayText = computed(() => capitalize(dayLong(this.today())));

  private readonly any = httpResource<Page<WorkOrderSummary>>(() => ({
    url: `${API}/work-orders`,
    params: { pageSize: 1 },
  }));
  private readonly overdue = httpResource<Page<WorkOrderSummary>>(() => ({
    url: `${API}/work-orders`,
    params: { overdue: true, sort: 'schedule', pageSize: ATTENTION_PAGE },
  }));
  private readonly stopped = httpResource<Page<WorkOrderSummary>>(() => ({
    url: `${API}/work-orders`,
    params: { status: 'WAITING_APPROVAL,ON_HOLD', sort: 'schedule', pageSize: ATTENTION_PAGE },
  }));
  private readonly todays = httpResource<Page<WorkOrderSummary>>(() => ({
    url: `${API}/work-orders`,
    params: {
      dateFrom: this.today(),
      dateTo: this.today(),
      status: 'SCHEDULED,IN_PROGRESS,COMPLETED',
      sort: 'schedule',
      pageSize: 50,
    },
  }));
  private readonly drafts = httpResource<Page<WorkOrderSummary>>(() => ({
    url: `${API}/work-orders`,
    params: { status: 'DRAFT', pageSize: 3 },
  }));
  /** Para los primeros pasos: ¿ya hay clientes? */
  private readonly customers = httpResource<Page<CustomerSummary>>(() =>
    this.any.hasValue() && this.any.value().total === 0
      ? { url: `${API}/customers`, params: { pageSize: 1 } }
      : undefined,
  );

  private readonly all = [this.any, this.overdue, this.stopped, this.todays, this.drafts];

  private readonly page = (r: (typeof this.all)[number]) => (r.hasValue() ? r.value() : null);

  protected readonly state = computed(() => {
    if (this.all.some((r) => r.error())) return 'error';
    if (!this.all.every((r) => r.hasValue())) return 'loading';
    return this.any.value()!.total === 0 ? 'empty' : 'ready';
  });

  protected readonly hasCustomers = computed(() =>
    this.customers.hasValue() ? this.customers.value().total > 0 : null,
  );

  /** Atrasadas primero, después las que esperan al cliente y las pausadas. */
  protected readonly attention = computed(() => {
    if (!this.overdue.hasValue() || !this.stopped.hasValue()) return [];
    const rank = (o: WorkOrderSummary) => (o.overdue ? 0 : o.status === 'WAITING_APPROVAL' ? 1 : 2);
    const today = this.today();
    return [...this.overdue.value().items, ...this.stopped.value().items]
      .sort((a, b) => rank(a) - rank(b))
      .map((o) => ({
        ...this.card(o),
        why: o.overdue
          ? `Nadie la empezó. Era para ${whenText(o, today).toLowerCase()}.`
          : (o.statusReason ?? ''),
        meta: `${orderNumber(o.number)} · ${serviceLabel(o.serviceType)} · ${o.assignee?.displayName ?? 'Sin asignar'}`,
        action:
          o.status === 'WAITING_APPROVAL'
            ? { label: 'El cliente aprobó', accion: 'aprobo' }
            : { label: o.overdue ? 'Reprogramar' : 'Reagendar', accion: 'agendar' },
      }));
  });

  protected readonly attentionMore = computed(
    () =>
      (this.page(this.overdue)?.total ?? 0) + (this.page(this.stopped)?.total ?? 0) >
      this.attention().length,
  );

  protected readonly todayList = computed(() =>
    (this.page(this.todays)?.items ?? []).map((o) => ({
      ...this.card(o),
      time: windowText(o.windowStart, o.windowEnd),
      work: `${serviceLabel(o.serviceType)} · ${orderEquipment(o.equipment)}`,
      assignee: o.assignee?.displayName ?? 'Sin asignar',
    })),
  );

  protected readonly draftList = computed(() =>
    (this.page(this.drafts)?.items ?? []).map((o) => ({
      ...this.card(o),
      meta: `${orderNumber(o.number)} · ${serviceLabel(o.serviceType)} · ${sitePlace(o.site)}`,
    })),
  );
  protected readonly draftCount = computed(() => this.page(this.drafts)?.total ?? 0);

  private card(o: WorkOrderSummary) {
    return {
      id: o.id,
      status: o.status,
      overdue: o.overdue,
      priority: o.priority,
      customer: o.site.customer.displayName,
      equipment: orderEquipment(o.equipment),
    };
  }

  protected link(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', ...path];
  }

  protected reload(): void {
    for (const r of this.all) if (r.error()) r.reload();
  }
}
