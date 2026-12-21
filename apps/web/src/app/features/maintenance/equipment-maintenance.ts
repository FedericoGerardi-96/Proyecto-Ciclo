import { HttpClient, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API, apiFieldErrors } from '../../core/api/api';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { Icon } from '../../shared/ui/icon';
import { tenantToday } from '../work-orders/order-ui';
import { orderNumber, whenText } from '../work-orders/work-orders';
import {
  contactText,
  type EquipmentMaintenance,
  isOpenPlan,
  originText,
  planDate,
} from './maintenance';
import {
  MaintenanceBadge,
  NextVisitField,
  NO_NEXT_VISIT,
  nextVisitInput,
  type NextVisitValue,
  TimingMark,
} from './maintenance-ui';

/**
 * «Próximo mantenimiento» en la ficha del equipo (diseño Gestión): el vigente
 * con de dónde salió y el último contacto, y los atajos para contactar,
 * cambiar la fecha o descartar. Sin uno, se puede sugerir desde acá.
 */
@Component({
  selector: 'ciclo-equipment-maintenance',
  imports: [RouterLink, Icon, MaintenanceBadge, TimingMark, NextVisitField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <section
      aria-labelledby="ef-mant"
      class="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ef-mant" class="m-0 text-base font-semibold">Próximo mantenimiento</h2>
        @if (current(); as c) {
          <ciclo-maintenance-badge [status]="c.status" />
        }
      </div>

      @if (data.error() && !data.hasValue()) {
        <p class="m-0 flex flex-wrap items-center gap-2 text-[15px] text-muted">
          No pudimos cargarlo.
          <button
            type="button"
            class="focus-ring min-h-10 cursor-pointer rounded border-0 bg-transparent px-1 font-[inherit] text-[15px] font-semibold text-primary-ink underline"
            (click)="data.reload()"
          >
            Reintentar
          </button>
        </p>
      } @else if (!data.hasValue()) {
        <div aria-hidden="true" class="h-16 animate-pulse rounded-lg bg-surface-muted"></div>
      } @else if (current(); as c) {
        <div class="flex flex-col gap-1">
          @if (c.open) {
            <span class="flex flex-wrap items-center gap-2"
              ><span class="text-[15px] font-semibold">Sugerido para el {{ c.date }}</span
              ><ciclo-timing-mark [timing]="c.plan.timing" [daysUntil]="c.plan.daysUntil"
            /></span>
          } @else if (c.plan.confirmedWorkOrder; as o) {
            <span class="text-[15px]"
              >Visita creada:
              <a
                [routerLink]="link('ordenes', o.id)"
                class="focus-ring rounded font-semibold text-primary-ink"
                >{{ orderNumber(o.number) }}</a>, {{ c.orderWhen }}</span
            >
          }
          <span class="text-sm text-muted">{{ c.origin }}.</span>
          <span class="text-sm text-muted">{{ c.last }}</span>
        </div>
        @if (c.open) {
          <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <a
              [routerLink]="link('mantenimientos')"
              [queryParams]="{ sede: siteId(), hoja: 'contactar' }"
              class="btn btn-primary focus-ring"
              ><ciclo-icon name="msg" [size]="18" />Contactar</a
            >
            <a
              [routerLink]="link('mantenimientos')"
              [queryParams]="{ sede: siteId(), hoja: 'fecha', plan: c.plan.id }"
              class="btn btn-secondary focus-ring"
              >Cambiar fecha</a
            >
            <a
              [routerLink]="link('mantenimientos')"
              [queryParams]="{ sede: siteId(), hoja: 'descartar', plan: c.plan.id }"
              class="btn btn-secondary focus-ring"
              >Descartar</a
            >
          </div>
        }
      } @else {
        <p class="m-0 text-[15px] font-medium text-ink-soft">Sin mantenimiento sugerido</p>
        <ciclo-next-visit-field
          name="sg-e"
          [today]="today()"
          [value]="next()"
          [error]="error()"
          help="Cuando se acerque la fecha, aparece en Mantenimientos para escribirle al cliente. Es una sugerencia, no un compromiso."
          (valueChange)="next.set($event); error.set(null)"
        />
        @if (nextInput()) {
          <button
            type="button"
            class="btn btn-primary focus-ring w-full sm:w-fit"
            [attr.aria-busy]="saving()"
            (click)="save()"
          >
            @if (saving()) {
              <ciclo-icon name="spinner" [size]="18" class="animate-spin" />
            }
            {{ saving() ? 'Guardando…' : 'Guardar sugerencia' }}
          </button>
        }
      }

      @if (saved()) {
        <p role="status" class="m-0 flex items-center gap-2 text-sm font-medium text-success">
          <ciclo-icon name="check" [size]="18" />{{ saved() }}
        </p>
      }

      @if (previous().length) {
        <div class="flex flex-col gap-2 border-t border-surface-muted pt-3">
          <button
            type="button"
            class="focus-ring flex min-h-11 w-fit cursor-pointer items-center gap-1.5 rounded border-0 bg-transparent px-0 font-[inherit] text-[15px] font-semibold text-primary-ink"
            [attr.aria-expanded]="showPrevious()"
            (click)="showPrevious.set(!showPrevious())"
          >
            <ciclo-icon name="chevronDown" [size]="18" [class.rotate-180]="showPrevious()" />{{
              showPrevious() ? 'Ocultar' : 'Ver'
            }}
            mantenimientos anteriores ({{ previous().length }})
          </button>
          @if (showPrevious()) {
            <ul class="m-0 flex list-none flex-col gap-2 p-0">
              @for (p of previous(); track p.id) {
                <li class="flex flex-col gap-1 rounded-lg bg-canvas px-3 py-2.5">
                  <span class="flex flex-wrap items-center gap-2"
                    ><ciclo-maintenance-badge [status]="p.status" /><span
                      class="text-sm text-ink-soft"
                      >{{ p.due }}</span
                    ></span
                  >
                  @if (p.reason) {
                    <span class="text-sm text-ink-soft italic">«{{ p.reason }}»</span>
                  }
                  @if (p.last) {
                    <span class="text-sm text-muted">{{ p.last }}</span>
                  }
                </li>
              }
            </ul>
          }
        </div>
      }
    </section>
  `,
})
export class EquipmentMaintenanceCard {
  private readonly http = inject(HttpClient);
  private readonly context = inject(TenantContextService);
  protected readonly today = tenantToday();
  protected readonly orderNumber = orderNumber;

  readonly equipmentId = input.required<string>();
  readonly siteId = input.required<string>();

  protected readonly data = httpResource<EquipmentMaintenance>(
    () => `${API}/equipment/${this.equipmentId()}/maintenance`,
  );

  protected readonly next = signal<NextVisitValue>(NO_NEXT_VISIT);
  protected readonly nextInput = computed(() => nextVisitInput(this.next()));
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly saved = signal<string | null>(null);
  protected readonly showPrevious = signal(false);

  protected readonly current = computed(() => {
    const plan = this.data.hasValue() ? this.data.value().current : null;
    if (!plan) return null;
    const today = this.today();
    const tz = this.context.tenant()?.timezone;
    const order = plan.confirmedWorkOrder;
    return {
      plan,
      status: plan.status,
      open: isOpenPlan(plan.status),
      date: planDate(plan.dueOn, today),
      origin: originText(plan),
      last: plan.lastContact
        ? `Último contacto: ${contactText(plan.lastContact, today, tz)}`
        : 'Sin contactos todavía.',
      orderWhen: order ? whenText(order, today).toLowerCase() : '',
    };
  });

  protected readonly previous = computed(() => {
    if (!this.data.hasValue()) return [];
    const today = this.today();
    const tz = this.context.tenant()?.timezone;
    return this.data.value().previous.map((p) => ({
      id: p.id,
      status: p.status,
      due: `Era para el ${planDate(p.dueOn, today)}`,
      reason: p.dismissReason,
      last: p.lastContact ? contactText(p.lastContact, today, tz) : '',
    }));
  });

  protected link(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', ...path];
  }

  protected async save(): Promise<void> {
    const next = this.nextInput();
    if (!next || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      const res = await firstValueFrom(
        this.http.post<{ plan: { dueOn: string } }>(`${API}/maintenance-plans`, {
          equipmentId: this.equipmentId(),
          ...next,
        }),
      );
      this.next.set(NO_NEXT_VISIT);
      this.saved.set(`Listo: sugerido para el ${planDate(res.plan.dueOn, this.today())}.`);
      this.data.reload();
    } catch (error) {
      const fields = apiFieldErrors(error);
      this.error.set(
        Object.values(fields)[0]?.[0] ?? 'No se guardó. Revisá la conexión y probá de nuevo.',
      );
    } finally {
      this.saving.set(false);
    }
  }
}
