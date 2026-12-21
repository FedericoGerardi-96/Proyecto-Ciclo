import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { Icon } from '../../shared/ui/icon';
import { addDays } from '../work-orders/work-orders';
import {
  addMonths,
  MAINTENANCE_STATUS,
  type MaintenanceStatus,
  type MaintenanceTiming,
  type NextMaintenanceInput,
  planDate,
  timingText,
} from './maintenance';

/** Estado del mantenimiento: rectángulo con ícono, nunca píldora (esas son de las órdenes). */
@Component({
  selector: 'ciclo-maintenance-badge',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  template: `<span
    class="inline-flex h-7 items-center gap-1.5 rounded-md pr-2.5 pl-2 text-[13px] leading-none font-semibold whitespace-nowrap"
    [class]="info().classes"
    ><ciclo-icon [name]="info().icon" [size]="15" />{{ info().label }}</span
  >`,
})
export class MaintenanceBadge {
  readonly status = input.required<MaintenanceStatus>();
  protected readonly info = computed(() => MAINTENANCE_STATUS[this.status()]);
}

/**
 * Qué tan cerca está la fecha: «Vencido hace 17 días» (naranja, va primero) o
 * «En 5 días» (gris). Más adelante, nada: solo la fecha.
 */
@Component({
  selector: 'ciclo-timing-mark',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @if (timing() === 'OVERDUE') {
      <span
        class="inline-flex h-6 items-center gap-1 rounded border border-[#9a3412] bg-[#fff1e6] pr-2 pl-1.5 text-[13px] leading-none font-bold whitespace-nowrap text-[#9a3412]"
        ><ciclo-icon name="warn" [size]="14" />{{ text() }}</span
      >
    } @else if (timing() === 'UPCOMING') {
      <span
        class="inline-flex h-6 items-center gap-1 rounded bg-[#eef1f4] pr-2 pl-1.5 text-[13px] leading-none font-semibold whitespace-nowrap text-ink-soft"
        ><ciclo-icon name="clock" [size]="14" />{{ text() }}</span
      >
    }
  `,
})
export class TimingMark {
  readonly timing = input.required<MaintenanceTiming | null>();
  readonly daysUntil = input.required<number | null>();
  protected readonly text = computed(() => timingText(this.daysUntil()));
}

/** Lo elegido en «¿Cuándo conviene volver?»: vacío = sin sugerir. */
export interface NextVisitValue {
  choice: '' | '3' | '6' | '12' | 'otra';
  date: string;
}

export const NO_NEXT_VISIT: NextVisitValue = { choice: '', date: '' };

/** La fecha que queda sugerida, o '' si no se eligió (o falta el día de «Otra fecha»). */
export function nextVisitDate(v: NextVisitValue, today: string): string {
  if (v.choice === 'otra') return v.date;
  return v.choice ? addMonths(today, Number(v.choice)) : '';
}

/** Para la API: los atajos van como intervalo («cada 6 meses»); «Otra fecha», como día. */
export function nextVisitInput(v: NextVisitValue): NextMaintenanceInput | null {
  if (v.choice === 'otra') return v.date ? { dueOn: v.date } : null;
  return v.choice ? { intervalMonths: Number(v.choice) } : null;
}

const OPTIONS = [
  { value: '3', label: '3 meses' },
  { value: '6', label: '6 meses' },
  { value: '12', label: '12 meses' },
  { value: 'otra', label: 'Otra fecha' },
] as const;

/**
 * «¿Cuándo conviene volver a revisarlo?»: la misma pregunta en el celular del
 * técnico, en «Finalizar» de la oficina y en la ficha del equipo. Opcional:
 * sin elegir no pasa nada.
 */
@Component({
  selector: 'ciclo-next-visit-field',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <fieldset
      class="m-0 flex flex-col gap-2.5 border-0 p-0"
      [attr.aria-describedby]="name() + '-ayuda'"
    >
      <legend class="mb-1 p-0 text-[15px] font-semibold">
        {{ legend() }} <span class="font-normal text-muted">(opcional)</span>
      </legend>
      <p [id]="name() + '-ayuda'" class="m-0 text-sm leading-5 text-muted">{{ help() }}</p>
      @if (replaces(); as r) {
        <p class="m-0 flex items-start gap-2 text-sm leading-5 text-ink-soft">
          <ciclo-icon name="info" [size]="18" class="mt-px text-info" />Ya tiene uno sugerido para
          el {{ r }}. Si elegís una fecha, reemplaza esa.
        </p>
      }
      <!-- Cuatro columnas solo si entran (la ficha del equipo es angosta). -->
      <div class="@container">
        <div
          [class]="compact() ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-2 gap-2 @md:grid-cols-4'"
        >
          @for (op of options; track op.value) {
            <label
              class="flex cursor-pointer items-center gap-2.5 rounded-[10px] border px-3 font-medium"
              [class]="
                (value().choice === op.value
                  ? 'border-2 border-primary bg-primary-subtle'
                  : 'border-line-strong bg-surface') +
                (compact() ? ' min-h-[52px] text-[17px]' : ' min-h-12 text-[15px]')
              "
            >
              <input
                type="radio"
                class="size-4 flex-none accent-[var(--brand-ink)]"
                [name]="name()"
                [checked]="value().choice === op.value"
                (change)="pick(op.value)"
              />
              {{ op.label }}
            </label>
          }
        </div>
      </div>
      @if (value().choice === 'otra') {
        <div class="flex flex-col gap-1.5">
          <label [for]="name() + '-f'" class="text-sm font-medium">Fecha sugerida</label>
          <input
            [id]="name() + '-f'"
            type="date"
            class="field"
            [min]="tomorrow()"
            [value]="value().date"
            [attr.aria-invalid]="error() ? true : null"
            [attr.aria-describedby]="error() ? name() + '-e' : null"
            (change)="value.set({ choice: 'otra', date: $any($event.target).value })"
          />
        </div>
      }
      @if (error()) {
        <p [id]="name() + '-e'" class="m-0 text-sm font-medium text-danger">{{ error() }}</p>
      }
      @if (picked()) {
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p role="status" class="m-0 flex items-center gap-2 text-sm font-medium text-success">
            <ciclo-icon name="check" [size]="18" />Queda sugerido para el {{ picked() }}.
          </p>
          <button
            type="button"
            class="focus-ring min-h-10 cursor-pointer rounded border-0 bg-transparent px-1 font-[inherit] text-sm font-medium text-muted underline"
            (click)="value.set({ choice: '', date: '' })"
          >
            Quitar
          </button>
        </div>
      }
    </fieldset>
  `,
})
export class NextVisitField {
  readonly value = model.required<NextVisitValue>();
  readonly today = input.required<string>();
  /** Prefijo de los ids y nombre del grupo de opciones. */
  readonly name = input('sg');
  readonly legend = input('¿Cuándo conviene volver a revisarlo?');
  readonly help = input(
    'Es una sugerencia para que la oficina le escriba al cliente cuando se acerque la fecha. No es un compromiso.',
  );
  /** Fecha del plan abierto que se reemplazaría. */
  readonly replacesDueOn = input<string | null>(null);
  /** En el celular del técnico: dos columnas y opciones más grandes. */
  readonly compact = input(false);
  readonly error = input<string | null>(null);

  protected readonly options = OPTIONS;
  protected readonly tomorrow = computed(() => addDays(this.today(), 1));
  protected readonly replaces = computed(() => {
    const due = this.replacesDueOn();
    return due ? planDate(due, this.today()) : null;
  });
  protected readonly picked = computed(() => {
    const date = nextVisitDate(this.value(), this.today());
    return date ? planDate(date, this.today()) : null;
  });

  protected pick(choice: NextVisitValue['choice']): void {
    this.value.set({ choice, date: choice === 'otra' ? this.value().date : '' });
  }
}
