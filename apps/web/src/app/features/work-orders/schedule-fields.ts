import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { API } from '../../core/api/api';
import { Icon } from '../../shared/ui/icon';
import type { Page } from '../business/business';
import { type Assignable, tenantToday } from './order-ui';
import {
  addDays,
  BUSY_STATUSES,
  capitalize,
  dayShort,
  orderNumber,
  overlaps,
  windowText,
  type WorkOrderSummary,
} from './work-orders';

/** Lo que se está eligiendo: vacío = sin dato. */
export interface ScheduleValue {
  date: string;
  start: string;
  end: string;
  assigneeId: string;
}

export const EMPTY_SCHEDULE: ScheduleValue = { date: '', start: '', end: '', assigneeId: '' };

export interface ScheduleErrors {
  date?: string;
  window?: string;
  assignee?: string;
}

/**
 * Validación del diseño. `required` (agendar): fecha y técnico obligatorios.
 * Sin `required` (alta): van los dos o ninguno, así la orden queda agendada
 * o sin agendar a propósito.
 */
export function scheduleErrors(v: ScheduleValue, required: boolean): ScheduleErrors {
  const e: ScheduleErrors = {};
  if (v.start && v.end && v.end <= v.start)
    e.window = 'La hora de fin tiene que ser posterior a la de inicio.';
  if ((v.start || v.end) && !v.date) e.date = 'Elegí la fecha de la visita.';
  if (required) {
    if (!v.date) e.date = 'Elegí la fecha de la visita.';
    if (!v.assigneeId) e.assignee = 'Elegí quién va.';
  } else {
    if (v.date && !v.assigneeId)
      e.assignee = 'Elegí quién va o sacá la fecha para guardarla sin agendar.';
    if (v.assigneeId && !v.date)
      e.date = 'Elegí la fecha o sacá el técnico para guardarla sin agendar.';
  }
  return e;
}

/**
 * «¿Cuándo y quién?»: fecha, ventana horaria y técnico, con la carga de cada
 * uno ese día y el aviso de superposición (no bloquea: se puede agendar igual).
 * Se usa en el alta y en el diálogo de agendar.
 */
@Component({
  selector: 'ciclo-schedule-fields',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  template: `
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
      <div class="col-span-2 flex flex-col gap-1.5 sm:col-span-1">
        <label [for]="prefix()" class="text-sm font-medium">Fecha</label>
        <input
          [id]="prefix()"
          type="date"
          class="field"
          [value]="value().date"
          [attr.aria-describedby]="errors().date ? prefix() + '-e' : null"
          [attr.aria-invalid]="errors().date ? true : null"
          (change)="set({ date: $any($event.target).value })"
        />
      </div>
      <div class="flex flex-col gap-1.5">
        <label [for]="prefix() + '-d'" class="text-sm font-medium"
          >Desde <span class="font-normal text-muted">(opcional)</span></label
        >
        <input
          [id]="prefix() + '-d'"
          type="time"
          class="field"
          [value]="value().start"
          (change)="set({ start: $any($event.target).value })"
        />
      </div>
      <div class="flex flex-col gap-1.5">
        <label [for]="prefix() + '-a'" class="text-sm font-medium"
          >Hasta <span class="font-normal text-muted">(opcional)</span></label
        >
        <input
          [id]="prefix() + '-a'"
          type="time"
          class="field"
          [value]="value().end"
          [attr.aria-describedby]="errors().window ? prefix() + '-h' : null"
          [attr.aria-invalid]="errors().window ? true : null"
          (change)="set({ end: $any($event.target).value })"
        />
      </div>
    </div>
    <div class="-mt-1 flex flex-wrap gap-2" role="group" aria-label="Fechas rápidas">
      @for (q of quick(); track q.date) {
        <button
          type="button"
          class="focus-ring min-h-10 cursor-pointer rounded-full border bg-surface px-3.5 font-[inherit] text-sm font-medium text-ink"
          [class]="
            value().date === q.date
              ? 'border-2 border-primary bg-primary-subtle'
              : 'border-line-strong'
          "
          [attr.aria-pressed]="value().date === q.date"
          (click)="set({ date: q.date })"
        >
          {{ q.label }}
        </button>
      }
      @if (value().date) {
        <button
          type="button"
          class="focus-ring min-h-10 cursor-pointer rounded-full border-0 bg-transparent px-2 font-[inherit] text-sm font-medium text-muted underline"
          (click)="set({ date: '', start: '', end: '' })"
        >
          Sacar la fecha
        </button>
      }
    </div>
    @if (errors().date) {
      <p [id]="prefix() + '-e'" class="m-0 -mt-2 text-sm font-medium text-danger">
        {{ errors().date }}
      </p>
    }
    @if (errors().window) {
      <p [id]="prefix() + '-h'" class="m-0 -mt-2 text-sm font-medium text-danger">
        {{ errors().window }}
      </p>
    }

    <fieldset [id]="prefix() + '-tec'" class="m-0 flex flex-col gap-2 border-0 p-0">
      <legend class="mb-2 p-0 text-sm font-medium">Técnico</legend>
      <div class="grid gap-2 sm:grid-cols-2">
        @for (t of people(); track t.id) {
          <label
            class="flex min-h-14 cursor-pointer items-center gap-3 rounded-[10px] border px-3 py-2"
            [class]="
              value().assigneeId === t.id
                ? 'border-2 border-primary bg-primary-subtle'
                : 'border-line-strong bg-surface'
            "
          >
            <input
              type="radio"
              class="size-4 flex-none accent-[var(--brand-ink)]"
              [name]="prefix() + '-tec'"
              [checked]="value().assigneeId === t.id"
              (change)="set({ assigneeId: t.id })"
            />
            <span class="flex flex-col">
              <span class="text-[15px] font-semibold"
                >{{ t.name }}{{ t.isMe ? ' (vos)' : '' }}</span
              >
              <span class="text-[13px] text-muted">{{ load(t) }}</span>
            </span>
          </label>
        }
      </div>
      @if (value().assigneeId) {
        <button
          type="button"
          class="focus-ring min-h-10 w-fit cursor-pointer rounded border-0 bg-transparent px-1 font-[inherit] text-sm font-medium text-muted underline"
          (click)="set({ assigneeId: '' })"
        >
          Sacar el técnico
        </button>
      }
      @if (errors().assignee) {
        <p class="m-0 text-sm font-medium text-danger">{{ errors().assignee }}</p>
      }
    </fieldset>

    @if (clash(); as c) {
      <div
        role="status"
        class="flex gap-3 rounded-[10px] border border-warning-line bg-warning-bg px-4 py-3"
      >
        <ciclo-icon name="warn" class="mt-px flex-none text-warning" />
        <div class="flex flex-col gap-0.5">
          <span class="text-[15px] font-semibold text-warning">Se superpone con otra visita</span>
          <span class="text-sm leading-5 text-ink-soft">{{ c }} Podés agendarla igual.</span>
        </div>
      </div>
    }
  `,
})
export class ScheduleFields {
  private readonly today = tenantToday();

  /** Se actualiza al instante (dos cambios seguidos no se pisan) y avisa con `valueChange`. */
  readonly value = model.required<ScheduleValue>();
  readonly people = input.required<readonly Assignable[]>();
  readonly errors = input<ScheduleErrors>({});
  /** Prefijo de los ids (hay uno en el alta y otro en el diálogo). */
  readonly prefix = input('f-fecha');
  /** La orden que se está agendando no cuenta como carga propia. */
  readonly excludeId = input<string | null>(null);

  /** Visitas de ese día, para la carga de cada técnico y el aviso de superposición. */
  /** Solo el día: cambiar el técnico o el horario no vuelve a pedir las visitas. */
  private readonly date = computed(() => this.value().date);
  private readonly day = httpResource<Page<WorkOrderSummary>>(() =>
    this.date()
      ? {
          url: `${API}/work-orders`,
          params: {
            dateFrom: this.date(),
            dateTo: this.date(),
            status: BUSY_STATUSES.join(','),
            sort: 'schedule',
            pageSize: 100,
          },
        }
      : undefined,
  );

  private readonly busy = computed(() =>
    this.day.hasValue() && this.value().date
      ? this.day.value().items.filter((o) => o.id !== this.excludeId())
      : [],
  );

  protected readonly quick = computed(() => {
    const today = this.today();
    const list = [
      { label: 'Hoy', date: today },
      { label: 'Mañana', date: addDays(today, 1) },
    ];
    // El lunes que viene, si no es mañana.
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
    const toMonday = (8 - weekday) % 7 || 7;
    if (toMonday > 1) {
      const monday = addDays(today, toMonday);
      list.push({ label: capitalize(dayShort(monday)).replace(/ \S+$/, ''), date: monday });
    }
    return list;
  });

  protected load(t: Assignable): string {
    if (!this.value().date) return t.role;
    const visits = this.busy().filter((o) => o.assignee?.id === t.id);
    if (!visits.length) return 'Libre ese día';
    if (visits.length === 1)
      return `1 visita: ${windowText(visits[0]!.windowStart, visits[0]!.windowEnd).toLowerCase()}`;
    return `${visits.length} visitas ese día`;
  }

  protected readonly clash = computed(() => {
    const v = this.value();
    if (!v.date || !v.assigneeId || !v.start || !v.end) return null;
    const other = this.busy().find(
      (o) =>
        o.assignee?.id === v.assigneeId && overlaps(o, { windowStart: v.start, windowEnd: v.end }),
    );
    if (!other) return null;
    const who = this.people().find((p) => p.id === v.assigneeId)?.firstName ?? 'El técnico';
    return `${who} ya tiene ${orderNumber(other.number)} (${other.site.customer.displayName}) de ${windowText(other.windowStart, other.windowEnd)}.`;
  });

  protected set(patch: Partial<ScheduleValue>): void {
    this.value.set({ ...this.value(), ...patch });
  }
}
