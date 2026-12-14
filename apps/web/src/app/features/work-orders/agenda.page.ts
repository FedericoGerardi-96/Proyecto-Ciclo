import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { API } from '../../core/api/api';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { Icon } from '../../shared/ui/icon';
import { type Page, plural, shortAddress } from '../business/business';
import { LoadError, Loading } from '../business/states';
import { OrdersHeader, OrderTags, team, tenantToday } from './order-ui';
import {
  addDays,
  capitalize,
  dayLong,
  daysBetween,
  hour,
  orderEquipment,
  orderNumber,
  serviceLabel,
  windowText,
  type WorkOrderStatus,
  type WorkOrderSummary,
} from './work-orders';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_STATUSES: readonly WorkOrderStatus[] = [
  'SCHEDULED',
  'IN_PROGRESS',
  'ON_HOLD',
  'WAITING_APPROVAL',
  'COMPLETED',
];

/**
 * Agenda (diseño Órdenes, vista «agenda»): un día, una columna por técnico,
 * con huecos libres y avisos de visitas superpuestas. Sirve para ver quién
 * está libre antes de agendar. Las sin agendar quedan abajo.
 */
@Component({
  selector: 'ciclo-agenda-page',
  imports: [RouterLink, Icon, Loading, LoadError, OrdersHeader, OrderTags],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './agenda.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-6' },
})
export class AgendaPage {
  private readonly context = inject(TenantContextService);
  private readonly router = inject(Router);
  protected readonly today = tenantToday();
  private readonly people = team();

  /** `?dia=2026-12-17` (hoy si falta). */
  readonly dia = input<string>();
  protected readonly day = computed(() => {
    const d = this.dia();
    return d && DAY.test(d) ? d : this.today();
  });

  protected readonly orders = httpResource<Page<WorkOrderSummary>>(() => ({
    url: `${API}/work-orders`,
    params: {
      dateFrom: this.day(),
      dateTo: this.day(),
      status: DAY_STATUSES.join(','),
      sort: 'schedule',
      pageSize: 100,
    },
  }));
  protected readonly drafts = httpResource<Page<WorkOrderSummary>>(() => ({
    url: `${API}/work-orders`,
    params: { status: 'DRAFT', pageSize: 1 },
  }));

  protected readonly title = computed(() => {
    const n = daysBetween(this.today(), this.day());
    const prefix = n === 0 ? 'Hoy, ' : n === 1 ? 'Mañana, ' : n === -1 ? 'Ayer, ' : '';
    return prefix ? prefix + dayLong(this.day()) : capitalize(dayLong(this.day()));
  });

  protected readonly state = computed(() => {
    if (this.orders.error() || this.people.members.error()) return 'error';
    return this.orders.hasValue() && this.people.members.hasValue() ? 'ready' : 'loading';
  });

  /** Técnicos siempre; el resto, solo si tiene visitas ese día. */
  protected readonly columns = computed(() => {
    if (!this.orders.hasValue()) return [];
    const orders = this.orders.value().items;
    return this.people
      .assignable()
      .filter((p) => p.isTechnician || orders.some((o) => o.assignee?.id === p.id))
      .map((p) => {
        const mine = orders.filter((o) => o.assignee?.id === p.id);
        let end = '';
        let endOrder: WorkOrderSummary | null = null;
        const items = mine.map((o) => {
          let clash = '';
          let gap = '';
          if (o.windowStart && end && endOrder) {
            if (o.windowStart < end) {
              const until = o.windowEnd && o.windowEnd < end ? o.windowEnd : end;
              clash = `Se superpone con ${orderNumber(endOrder.number)} de ${hour(o.windowStart)} a ${hour(until)} h`;
            } else if (o.windowStart > end) {
              gap = `Libre de ${hour(end)} a ${hour(o.windowStart)} h`;
            }
          }
          if (o.windowEnd && o.windowEnd > end) {
            end = o.windowEnd;
            endOrder = o;
          }
          return {
            id: o.id,
            clash,
            gap,
            time: windowText(o.windowStart, o.windowEnd),
            status: o.status,
            overdue: o.overdue,
            priority: o.priority,
            customer: o.site.customer.displayName,
            address: shortAddress(o.site),
            work: `${serviceLabel(o.serviceType)} · ${orderEquipment(o.equipment)}`,
          };
        });
        return {
          id: p.id,
          name: p.name + (p.isMe ? ' (vos)' : ''),
          plainName: p.name,
          initials: p.initials,
          load: mine.length ? plural(mine.length, 'visita', 'visitas') : 'Libre',
          items,
        };
      });
  });

  protected readonly draftCount = computed(() =>
    this.drafts.hasValue() ? this.drafts.value().total : 0,
  );

  protected link(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', 'ordenes', ...path];
  }

  protected goTo(day: string): void {
    if (!DAY.test(day)) return;
    void this.router.navigate(this.link('agenda'), {
      queryParams: { dia: day === this.today() ? null : day },
    });
  }

  protected shift(days: number): void {
    this.goTo(addDays(this.day(), days));
  }

  protected reload(): void {
    this.orders.reload();
    this.people.members.reload();
  }
}
