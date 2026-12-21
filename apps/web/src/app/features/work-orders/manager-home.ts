import { httpResource, type HttpResourceRef } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { type Params, RouterLink } from '@angular/router';
import { API } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { Icon } from '../../shared/ui/icon';
import {
  type CustomerSummary,
  customerIcon,
  equipmentTitle,
  type Page,
} from '../business/business';
import { LoadError } from '../business/states';
import {
  groupWarnings,
  type MaintenanceGroup,
  type MaintenanceNext,
  planDate,
  siteLine,
} from '../maintenance/maintenance';
import { TimingMark } from '../maintenance/maintenance-ui';
import { OrderTags, tenantToday } from './order-ui';
import {
  capitalize,
  dayLong,
  orderEquipment,
  orderNumber,
  serviceLabel,
  whenText,
  windowText,
  type WorkOrderSummary,
} from './work-orders';

const ATTENTION_PAGE = 20;

/** `GET /dashboard` (Hito 4). */
interface Dashboard {
  today: string;
  weekStart: string;
  counts: {
    visitsToday: number;
    unassigned: number;
    inProgress: number;
    completedThisWeek: number;
    maintenanceToContact: number;
    maintenanceOverdue: number;
  };
  maintenanceGroups: MaintenanceGroup[];
  nextMaintenance: MaintenanceNext | null;
}

/**
 * Inicio de la oficina (diseño Órdenes, vista «inicio»): los números del día
 * (cada uno lleva a su lista), lo que necesita atención (atrasadas, esperando
 * al cliente, en pausa), las visitas de hoy y a quién escribirle por el
 * próximo mantenimiento. Sin órdenes, los primeros pasos.
 */
@Component({
  selector: 'ciclo-manager-home',
  imports: [RouterLink, Icon, LoadError, OrderTags, TimingMark],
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
  /** Los números y los clientes para contactar (Hito 4). */
  protected readonly dashboard = httpResource<Dashboard>(() => `${API}/dashboard`);
  /** Para los primeros pasos: ¿ya hay clientes? */
  private readonly customers = httpResource<Page<CustomerSummary>>(() =>
    this.any.hasValue() && this.any.value().total === 0
      ? { url: `${API}/customers`, params: { pageSize: 1 } }
      : undefined,
  );

  private readonly all: HttpResourceRef<unknown>[] = [
    this.any,
    this.overdue,
    this.stopped,
    this.todays,
    this.dashboard,
  ];

  private readonly page = (r: HttpResourceRef<Page<WorkOrderSummary> | undefined>) =>
    r.hasValue() ? r.value() : null;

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

  /** Cada número lleva a su lista filtrada. */
  protected readonly tiles = computed(() => {
    if (!this.dashboard.hasValue()) return [];
    const { counts } = this.dashboard.value();
    const overdue = counts.maintenanceOverdue;
    const tile = (n: number, label: string, link: string[], query: Params, sub = '') => ({
      n,
      label,
      sub,
      link,
      query,
    });
    return [
      tile(counts.visitsToday, 'Visitas de hoy', this.link('ordenes', 'agenda'), {}),
      tile(counts.unassigned, 'Sin asignar', this.link('ordenes'), { tecnico: 'nadie' }),
      tile(counts.inProgress, 'En curso', this.link('ordenes'), { estado: 'IN_PROGRESS' }),
      tile(counts.completedThisWeek, 'Finalizadas esta semana', this.link('ordenes'), {
        estado: 'COMPLETED',
        fecha: 'semana',
      }),
      tile(
        counts.maintenanceToContact,
        'Mantenimientos para contactar',
        this.link('mantenimientos'),
        {},
        overdue ? (overdue === 1 ? '1 vencido' : `${overdue} vencidos`) : '',
      ),
    ];
  });

  /** «Para contactar»: hasta 5 clientes, los más urgentes primero. */
  protected readonly toContact = computed(() => {
    if (!this.dashboard.hasValue()) return [];
    const today = this.today();
    const tz = this.context.tenant()?.timezone;
    return this.dashboard.value().maintenanceGroups.map((g) => ({
      id: g.site.id,
      customer: g.customer.displayName,
      site: siteLine(g),
      icon: customerIcon(g.customer.type),
      items: g.plans.map((p) => ({
        id: p.id,
        equipment: `${equipmentTitle(p.equipment)}${p.equipment.location ? `, ${p.equipment.location.toLowerCase()}` : ''}`,
        due: `Sugerido para el ${planDate(p.dueOn, today)}`,
        timing: p.timing,
        daysUntil: p.daysUntil,
      })),
      warnings: groupWarnings(g, today, false, tz),
    }));
  });
  protected readonly toContactTotal = computed(() =>
    this.dashboard.hasValue() ? this.dashboard.value().counts.maintenanceToContact : 0,
  );

  /** Sin nadie para contactar: cuándo vence el próximo. */
  protected readonly nextText = computed(() => {
    const next = this.dashboard.hasValue() ? this.dashboard.value().nextMaintenance : null;
    if (!next)
      return 'Se suman cuando un técnico sugiere cuándo volver al finalizar una visita.';
    return `El próximo vence el ${planDate(next.dueOn, this.today())}: ${equipmentTitle(next.equipment)} de ${next.customerName}.`;
  });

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
