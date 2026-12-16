import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { API, ROLE_LABEL, type TenantMember } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { Icon } from '../../shared/ui/icon';
import { type Priority, STATUS, todayIn, type WorkOrderStatus } from './work-orders';

/** Estado de una orden: ícono + texto, nunca solo color. */
@Component({
  selector: 'ciclo-status-badge',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <span
      class="inline-flex h-6 items-center gap-1 rounded-full px-2 text-[13px] leading-none font-semibold whitespace-nowrap"
      [class]="info().classes"
    >
      <ciclo-icon [name]="info().icon" [size]="13" [stroke]="2.25" />{{ info().label }}
    </span>
  `,
})
export class StatusBadge {
  readonly status = input.required<WorkOrderStatus>();
  protected readonly info = computed(() => STATUS[this.status()]);
}

/** Estado, «Atrasada» (reemplaza a «Agendada») y prioridad alta o urgente. */
@Component({
  selector: 'ciclo-order-tags',
  imports: [Icon, StatusBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex flex-wrap items-center gap-1.5' },
  template: `
    @if (overdue()) {
      <span
        class="inline-flex h-6 items-center gap-1 rounded-full border border-danger-line bg-danger-bg px-2 text-[13px] leading-none font-semibold whitespace-nowrap text-danger"
      >
        <ciclo-icon name="clock" [size]="13" [stroke]="2.25" />Atrasada
      </span>
    } @else if (!(hideScheduled() && status() === 'SCHEDULED')) {
      <ciclo-status-badge [status]="status()" />
    }
    @if (priority() === 'URGENT') {
      <span
        class="inline-flex h-6 items-center gap-1 rounded-full bg-danger px-2 text-[13px] leading-none font-semibold whitespace-nowrap text-white"
      >
        <ciclo-icon name="alert" [size]="13" [stroke]="2.25" />Urgente
      </span>
    } @else if (priority() === 'HIGH') {
      <span
        class="inline-flex h-6 items-center gap-1 rounded-full border border-danger-line bg-surface px-2 text-[13px] leading-none font-semibold whitespace-nowrap text-danger"
      >
        <ciclo-icon name="warn" [size]="13" [stroke]="2.25" />Alta
      </span>
    }
  `,
})
export class OrderTags {
  readonly status = input.required<WorkOrderStatus>();
  readonly overdue = input(false);
  readonly priority = input<Priority>('NORMAL');
  /** «Agendada» no se muestra (en «Mis visitas» casi todas lo están). */
  readonly hideScheduled = input(false);
}

/** Encabezado de Órdenes con «Lista / Agenda» y «Nueva orden». */
@Component({
  selector: 'ciclo-orders-header',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <div class="flex flex-wrap items-center justify-between gap-4">
      <h1 class="m-0 text-2xl leading-tight font-bold tracking-[-0.02em] lg:text-[28px]">
        Órdenes
      </h1>
      @if (showNew()) {
        <a [routerLink]="base('nueva')" class="btn btn-primary focus-ring w-full sm:w-auto"
          ><ciclo-icon name="plus" [size]="18" />Nueva orden</a
        >
      }
    </div>
    <nav
      aria-label="Forma de ver las órdenes"
      class="flex w-full gap-1 self-start rounded-[10px] bg-surface-muted p-1 sm:w-auto"
    >
      @for (v of views; track v.path) {
        <a
          [routerLink]="v.path ? base(v.path) : base()"
          class="focus-ring flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg border px-4 text-[15px] text-ink no-underline sm:flex-none"
          [class]="
            current() === v.id
              ? 'border-line-strong bg-surface font-semibold'
              : 'border-transparent font-medium'
          "
          [attr.aria-current]="current() === v.id ? 'page' : null"
          ><ciclo-icon [name]="v.icon" [size]="18" />{{ v.label }}</a
        >
      }
    </nav>
  `,
})
export class OrdersHeader {
  private readonly context = inject(TenantContextService);
  readonly current = input.required<'list' | 'agenda'>();
  readonly showNew = input(true);
  protected readonly views = [
    { id: 'list', label: 'Lista', icon: 'clip', path: '' },
    { id: 'agenda', label: 'Agenda', icon: 'calendar', path: 'agenda' },
  ] as const;

  protected base(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', 'ordenes', ...path];
  }
}

export interface Assignable {
  id: string;
  name: string;
  firstName: string;
  initials: string;
  role: string;
  isTechnician: boolean;
  isMe: boolean;
}

/**
 * Quién puede ir a una visita: los miembros activos. Primero los técnicos;
 * el propietario y el coordinador también, porque en empresas chicas salen.
 */
export function team() {
  const context = inject(TenantContextService);
  const session = inject(SessionService);
  const members = httpResource<TenantMember[]>(() => `${API}/tenants/current/members`);
  const myId = computed(
    () => session.me()?.memberships.find((m) => m.tenant.slug === context.slug())?.id ?? null,
  );
  const assignable = computed<Assignable[]>(() => {
    if (!members.hasValue()) return [];
    const rank = { TECHNICIAN: 0, COORDINATOR: 1, OWNER: 2 } as const;
    return members
      .value()
      .filter((m) => m.status === 'ACTIVE')
      .sort(
        (a, b) =>
          rank[a.role] - rank[b.role] || a.user.displayName.localeCompare(b.user.displayName),
      )
      .map((m) => ({
        id: m.id,
        name: m.user.displayName,
        firstName: m.user.displayName.split(' ')[0] ?? m.user.displayName,
        initials: m.user.displayName
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w.charAt(0).toUpperCase())
          .join(''),
        role: ROLE_LABEL[m.role],
        isTechnician: m.role === 'TECHNICIAN',
        isMe: m.id === myId(),
      }));
  });
  return { members, assignable, myId };
}

/** Hoy en la zona horaria de la empresa. */
export function tenantToday() {
  const context = inject(TenantContextService);
  return computed(() => todayIn(context.tenant()?.timezone));
}
