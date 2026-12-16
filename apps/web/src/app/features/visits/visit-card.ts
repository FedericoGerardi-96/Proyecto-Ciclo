import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OrderTags } from '../work-orders/order-ui';
import { orderEquipment, serviceLabel, whenText, windowText } from '../work-orders/work-orders';
import { addressShort, type VisitSummary } from './visits';

/** Una visita en la lista: cuándo, dónde, qué hay que hacer y, si está frenada, por qué. */
@Component({
  selector: 'ciclo-visit-card',
  imports: [RouterLink, OrderTags],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @let v = visit();
    <a
      [routerLink]="link()"
      class="focus-ring flex flex-col gap-2 rounded-xl border border-line bg-surface p-4 text-ink no-underline hover:border-line-strong"
    >
      <span class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-[15px] font-semibold">{{ when() }}</span>
        <ciclo-order-tags
          [status]="v.status"
          [overdue]="v.overdue"
          [priority]="v.priority"
          [hideScheduled]="true"
        />
      </span>
      <span class="flex flex-col gap-0.5">
        <span class="text-[17px] leading-6 font-semibold">{{ v.site.customer.displayName }}</span>
        <span class="text-[15px] leading-[22px] text-ink-soft">{{ address() }}</span>
        <span class="text-sm text-muted">{{ service() }} · {{ equipment() }}</span>
      </span>
      @if (reason()) {
        <span
          class="rounded-lg bg-canvas px-3 py-2 text-sm leading-5 whitespace-pre-line text-ink-soft"
          >{{ reason() }}</span
        >
      }
    </a>
  `,
})
export class VisitCard {
  readonly visit = input.required<VisitSummary>();
  readonly today = input.required<string>();
  readonly link = input.required<string[]>();

  /** Hoy alcanza con el horario; otro día, también la fecha. */
  protected readonly when = computed(() => {
    const v = this.visit();
    return v.scheduledDate === this.today()
      ? windowText(v.windowStart, v.windowEnd)
      : whenText(v, this.today());
  });
  protected readonly address = computed(() => addressShort(this.visit().site));
  protected readonly service = computed(() => serviceLabel(this.visit().serviceType));
  protected readonly equipment = computed(() => orderEquipment(this.visit().equipment));
  protected readonly reason = computed(() => {
    const v = this.visit();
    return ['ON_HOLD', 'WAITING_APPROVAL', 'CANCELLED'].includes(v.status) ? v.statusReason : null;
  });
}
