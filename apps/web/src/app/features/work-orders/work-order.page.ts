import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API, apiErrorCode, apiFieldErrors } from '../../core/api/api';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { type IconName, Icon } from '../../shared/ui/icon';
import {
  addressLine1,
  equipmentTitle,
  formatCapacity,
  isNotFound,
  siteTitle,
  telHref,
} from '../business/business';
import { type Crumb, Crumbs } from '../business/crumbs';
import { LoadError, Loading, NotFound } from '../business/states';
import { type NextMaintenanceInput, planDate } from '../maintenance/maintenance';
import {
  NextVisitField,
  NO_NEXT_VISIT,
  nextVisitDate,
  nextVisitInput,
  type NextVisitValue,
} from '../maintenance/maintenance-ui';
import { FlashService } from '../shell/flash.service';
import { OrderTags, StatusBadge, team, tenantToday } from './order-ui';
import {
  EMPTY_SCHEDULE,
  type ScheduleErrors,
  ScheduleFields,
  scheduleErrors,
  type ScheduleValue,
} from './schedule-fields';
import {
  daysBetween,
  historyEntries,
  isClosed,
  lastStatusEvent,
  momentText,
  orderNumber,
  relativeDay,
  type ScheduleInput,
  serviceLabel,
  sitePlace,
  whenText,
  windowText,
  type WorkOrder,
  type WorkOrderStatus,
} from './work-orders';

type DialogKind =
  | 'agendar'
  | 'quitar'
  | 'pausar'
  | 'aprobacion'
  | 'cancelar'
  | 'aprobo'
  | 'finalizar'
  | 'conflicto';

/** Lo que se quería guardar cuando otra persona cambió la orden. */
interface Pending {
  kind: Exclude<DialogKind, 'conflicto'>;
  text: string;
  schedule: ScheduleValue;
  marked: string[];
  option: 'ahora' | 'otro';
}

interface Action {
  id: string;
  label: string;
  icon: IconName;
  run: () => void;
  danger?: boolean;
}

const REASON_MAX = 1000;
const RESULT_MAX = 4000;

/**
 * Ficha de la orden para la oficina (diseño Órdenes, vista «orden»): el
 * trabajo, los pasos, el historial y la visita, con las acciones que permite
 * el estado actual (`allowedTransitions`). Los cambios se confirman en un
 * diálogo; si otra persona cambió la orden mientras tanto, se avisa y se
 * puede guardar igual o dejarla como quedó.
 */
@Component({
  selector: 'ciclo-work-order-page',
  imports: [
    RouterLink,
    Icon,
    Crumbs,
    Loading,
    LoadError,
    NotFound,
    OrderTags,
    StatusBadge,
    ScheduleFields,
    NextVisitField,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './work-order.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-6', '(document:keydown.escape)': 'onEscape()' },
})
export class WorkOrderPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly flash = inject(FlashService);
  private readonly context = inject(TenantContextService);
  protected readonly today = tenantToday();
  protected readonly people = team();

  readonly orderId = input.required<string>();
  /** `?accion=agendar|aprobo`: abre ese diálogo al entrar (desde el inicio o la edición). */
  readonly accion = input<string>();

  protected readonly order = httpResource<WorkOrder>(() => `${API}/work-orders/${this.orderId()}`);

  /** La orden cargada, o `undefined` (leer `value()` con error tira una excepción). */
  private readonly current = computed(() =>
    this.order.hasValue() ? this.order.value() : undefined,
  );

  protected readonly state = computed(() => {
    if (this.order.error()) return isNotFound(this.order.error()) ? 'not-found' : 'error';
    return this.order.hasValue() ? 'ready' : 'loading';
  });

  private readonly tz = computed(() => this.context.tenant()?.timezone);

  // ---- Vista ---------------------------------------------------------------------
  protected readonly view = computed(() => {
    const o = this.current();
    if (!o) return null;
    const today = this.today();
    const done = o.checklist.filter((c) => c.done).length;
    const e = o.equipment;
    const phone = o.site.customer.contactPhone;
    return {
      number: orderNumber(o.number),
      title: `${serviceLabel(o.serviceType)} · ${o.site.customer.displayName}`,
      description: o.description,
      equipment: e
        ? {
            id: e.id,
            title: equipmentTitle(e),
            detail: [e.location, formatCapacity(e.capacity), siteTitle(o.site)]
              .filter(Boolean)
              .join(' · '),
          }
        : null,
      result: o.resultSummary,
      materials: o.materials,
      progress: `${done} de ${o.checklist.length}`,
      steps: o.checklist.map((c) => ({
        id: c.id,
        label: c.label,
        done: c.done,
        note: c.note,
        detail: c.done
          ? [c.doneBy?.displayName, c.doneAt ? momentText(c.doneAt, this.tz(), today) : null]
              .filter(Boolean)
              .join(' · ')
          : c.required
            ? ''
            : 'Opcional',
      })),
      history: historyEntries(o.events, this.tz(), today),
      visit: {
        day: o.scheduledDate ? relativeDay(o.scheduledDate, today) : 'Sin fecha',
        window: o.scheduledDate
          ? windowText(o.windowStart, o.windowEnd)
          : 'Agendala para que el técnico la vea',
        assignee: o.assignee?.displayName ?? 'Sin asignar',
        address: addressLine1(o.site),
        place: sitePlace(o.site),
        access: o.site.accessNotes,
        contact: o.site.customer.contactName ?? o.site.customer.displayName,
        phone,
        phoneHref: phone ? telHref(phone) : null,
      },
    };
  });

  /** Aviso arriba de la ficha: por qué está frenada, atrasada o cancelada. */
  protected readonly notice = computed(() => {
    const o = this.current();
    if (!o) return null;
    const last = lastStatusEvent(o);
    const since = last
      ? `${momentText(last.createdAt, this.tz(), this.today())} · ${last.actor.displayName}`
      : '';
    if (o.overdue)
      return {
        tone: 'danger',
        icon: 'clock' as IconName,
        title: 'Atrasada',
        text: `Era para ${whenText(o, this.today()).toLowerCase()} y nadie la empezó.`,
      };
    if (o.status === 'ON_HOLD')
      return {
        tone: 'warning',
        icon: 'pause' as IconName,
        title: `En pausa desde ${since}`,
        text: o.statusReason,
      };
    if (o.status === 'WAITING_APPROVAL')
      return {
        tone: 'approval',
        icon: 'ask' as IconName,
        title: `Falta la respuesta del cliente · pedido ${since}`,
        text: o.statusReason,
      };
    if (o.status === 'CANCELLED')
      return {
        tone: 'muted',
        icon: 'ban' as IconName,
        title: `Cancelada ${since}`,
        text: o.statusReason,
      };
    return null;
  });

  // ---- Acciones -------------------------------------------------------------------
  private allowed(to: WorkOrderStatus): boolean {
    return !!this.current()?.allowedTransitions.some((t) => t.to === to);
  }

  /** Principal, secundaria y el resto en «Más», según el estado (diseño). */
  protected readonly actions = computed(() => {
    const o = this.current();
    if (!o) return { main: null, second: null, more: [] as Action[] };
    const s = o.status;
    const open = (kind: DialogKind) => () => this.openDialog(kind);
    const A: Record<string, Action> = {
      agendar: {
        id: 'agendar',
        label:
          s === 'DRAFT' ? 'Agendar' : s === 'SCHEDULED' ? 'Reprogramar o reasignar' : 'Reagendar',
        icon: 'calendar',
        run: open('agendar'),
      },
      editar: {
        id: 'editar',
        label: 'Editar',
        icon: 'pencil',
        run: () => void this.router.navigate(this.base(o.id, 'editar')),
      },
      empezar: {
        id: 'empezar',
        label: 'Marcar como empezada',
        icon: 'play',
        run: () => void this.quick('IN_PROGRESS', 'La visita está en curso.'),
      },
      retomar: {
        id: 'retomar',
        label: 'Retomar ahora',
        icon: 'play',
        run: () => void this.quick('IN_PROGRESS', 'La visita está en curso.'),
      },
      quitar: { id: 'quitar', label: 'Quitar de la agenda', icon: 'x', run: open('quitar') },
      pausar: { id: 'pausar', label: 'Pausar', icon: 'pause', run: open('pausar') },
      aprobacion: {
        id: 'aprobacion',
        label: 'Pedir aprobación',
        icon: 'ask',
        run: open('aprobacion'),
      },
      finalizar: { id: 'finalizar', label: 'Finalizar', icon: 'check', run: open('finalizar') },
      aprobo: {
        id: 'aprobo',
        label: 'El cliente aprobó: continuar',
        icon: 'check',
        run: open('aprobo'),
      },
      cancelar: {
        id: 'cancelar',
        label: 'Cancelar orden',
        icon: 'ban',
        run: open('cancelar'),
        danger: true,
      },
      otra: {
        id: 'otra',
        label: 'Crear otra orden acá',
        icon: 'plus',
        run: () =>
          void this.router.navigate(this.base('nueva'), {
            queryParams: o.equipment ? { equipo: o.equipment.id } : { sede: o.site.id },
          }),
      },
    };
    const can: Record<string, boolean> = {
      agendar: s === 'DRAFT' || s === 'SCHEDULED' || this.allowed('SCHEDULED'),
      editar: s === 'DRAFT' || s === 'SCHEDULED',
      empezar: s === 'SCHEDULED' && this.allowed('IN_PROGRESS'),
      retomar: s === 'ON_HOLD' && this.allowed('IN_PROGRESS'),
      quitar: s === 'SCHEDULED' && this.allowed('DRAFT'),
      pausar: this.allowed('ON_HOLD'),
      aprobacion: this.allowed('WAITING_APPROVAL'),
      finalizar: this.allowed('COMPLETED'),
      aprobo: s === 'WAITING_APPROVAL' && this.allowed('IN_PROGRESS'),
      cancelar: this.allowed('CANCELLED'),
      otra: isClosed(s),
    };
    const layout: Record<WorkOrderStatus, [string | null, string | null, string[]]> = {
      DRAFT: ['agendar', null, ['editar', 'cancelar']],
      SCHEDULED: [null, 'agendar', ['editar', 'empezar', 'quitar', 'cancelar']],
      IN_PROGRESS: [null, 'pausar', ['aprobacion', 'finalizar', 'cancelar']],
      ON_HOLD: ['agendar', null, ['retomar', 'cancelar']],
      WAITING_APPROVAL: ['aprobo', null, ['agendar', 'cancelar']],
      COMPLETED: [null, 'otra', []],
      CANCELLED: [null, 'otra', []],
    };
    const [main, second, more] = layout[s];
    const pick = (id: string | null) => (id && can[id] ? A[id]! : null);
    return {
      main: pick(main),
      second: pick(second),
      more: more.filter((id) => can[id]).map((id) => A[id]!),
    };
  });

  protected readonly menuOpen = signal(false);
  /** Error de una acción directa (empezar, retomar), fuera de un diálogo. */
  protected readonly pageError = signal<string | null>(null);
  protected readonly busy = signal(false);

  // ---- Diálogo --------------------------------------------------------------------
  protected readonly dialog = signal<DialogKind | null>(null);
  protected readonly text = signal('');
  protected readonly textError = signal<string | null>(null);
  protected readonly schedule = signal<ScheduleValue>(EMPTY_SCHEDULE);
  protected readonly scheduleErrs = signal<ScheduleErrors>({});
  protected readonly option = signal<'ahora' | 'otro'>('ahora');
  protected readonly marked = signal<string[]>([]);
  /** «¿Cuándo conviene volver?» al finalizar (Hito 4). */
  protected readonly nextVisit = signal<NextVisitValue>(NO_NEXT_VISIT);
  protected readonly nextVisitError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly dialogNetwork = signal(false);
  protected readonly dialogMessage = signal<string | null>(null);
  protected readonly pending = signal<Pending | null>(null);
  protected readonly conflictText = signal('');
  private returnFocus: HTMLElement | null = null;
  private readonly dialogEl = viewChild<ElementRef<HTMLElement>>('dialogEl');
  private autoOpened = false;

  protected readonly orderNumber = orderNumber;
  protected readonly serviceLabel = serviceLabel;
  protected readonly reasonMax = REASON_MAX;
  protected readonly resultMax = RESULT_MAX;

  protected readonly missingSteps = computed(() =>
    (this.current()?.checklist ?? []).filter((c) => c.required && !c.done),
  );

  protected readonly dialogInfo = computed(() => {
    const kind = this.dialog();
    const o = this.current();
    if (!kind || !o) return null;
    const s = o.status;
    const who = o.assignee?.displayName.split(' ')[0];
    const info: Record<
      DialogKind,
      {
        title: string;
        cta: string;
        secondary?: string;
        danger?: boolean;
        text?: string;
        label?: string;
        placeholder?: string;
        note?: string;
        max?: number;
      }
    > = {
      agendar: {
        title:
          s === 'DRAFT'
            ? 'Agendar la visita'
            : s === 'SCHEDULED'
              ? 'Reprogramar o reasignar'
              : 'Reagendar la visita',
        cta: s === 'DRAFT' ? 'Agendar visita' : 'Guardar',
        note:
          s === 'ON_HOLD' || s === 'WAITING_APPROVAL'
            ? 'Los pasos que ya se hicieron quedan guardados.'
            : undefined,
      },
      quitar: {
        title: '¿Quitar la visita de la agenda?',
        cta: 'Quitar de la agenda',
        secondary: 'No, volver',
        text: `La orden queda sin fecha ni técnico.${who ? ` ${who} deja de verla en su celular.` : ''}`,
      },
      pausar: {
        title: 'Pausar la visita',
        cta: 'Pausar visita',
        label: 'Motivo',
        placeholder: 'Por ejemplo: falta un repuesto.',
        max: REASON_MAX,
      },
      aprobacion: {
        title: 'Pedir aprobación del cliente',
        cta: 'Esperar aprobación',
        label: '¿Qué trabajo adicional hace falta?',
        placeholder: 'Por ejemplo: cambiar la plaqueta de control.',
        note: 'La visita queda frenada hasta que el cliente responda.',
        max: REASON_MAX,
      },
      cancelar: {
        title: '¿Cancelar la orden?',
        cta: 'Cancelar la orden',
        secondary: 'No, volver',
        danger: true,
        text: 'No se puede deshacer. Si el cliente vuelve a llamar, creás otra orden.',
        label: 'Motivo',
        placeholder: 'Por ejemplo: el cliente lo resolvió por su cuenta.',
        max: REASON_MAX,
      },
      aprobo: {
        title: 'El cliente aprobó',
        cta: this.option() === 'otro' ? 'Elegir fecha' : 'Continuar el trabajo',
      },
      finalizar: {
        title: 'Finalizar la orden',
        cta: 'Finalizar orden',
        label: '¿Qué se hizo?',
        placeholder: 'Por ejemplo: se destapó el desagüe y se limpió la bandeja.',
        note: 'Una vez finalizada no se puede volver a abrir.',
        max: RESULT_MAX,
      },
      conflicto: {
        title: 'Otra persona cambió esta orden',
        cta: 'Guardar lo mío igual',
        secondary: 'Dejarla como está',
        text: this.conflictText(),
      },
    };
    return info[kind];
  });

  /** «Como está ahora» y «Lo que estabas por guardar», al reagendar con conflicto. */
  protected readonly conflictCompare = computed(() => {
    const p = this.pending();
    const o = this.current();
    if (this.dialog() !== 'conflicto' || !p || p.kind !== 'agendar' || !o) return null;
    const name = (id: string) =>
      this.people.assignable().find((x) => x.id === id)?.name ?? 'Sin técnico';
    const now = `${whenText(o, this.today())} · ${o.assignee?.displayName ?? 'Sin técnico'}`;
    const mine = `${whenText(
      {
        scheduledDate: p.schedule.date || null,
        windowStart: p.schedule.start || null,
        windowEnd: p.schedule.end || null,
      },
      this.today(),
    )} · ${name(p.schedule.assigneeId)}`;
    return { now, mine };
  });

  constructor() {
    effect(() => {
      // Llegada con `?accion=`: abre el diálogo una sola vez.
      const accion = this.accion();
      if (this.autoOpened || !this.order.hasValue() || !accion) return;
      this.autoOpened = true;
      untracked(() => {
        const a = this.actions();
        const all = [a.main, a.second, ...a.more].filter(Boolean) as Action[];
        if (all.some((x) => x.id === accion)) this.openDialog(accion as DialogKind);
        void this.router.navigate([], { queryParams: { accion: null }, replaceUrl: true });
      });
    });
  }

  protected base(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', 'ordenes', ...path];
  }

  protected link(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', ...path];
  }

  protected readonly crumbs = computed<Crumb[]>(() => [
    { label: 'Órdenes', link: this.base() },
    { label: this.current() ? orderNumber(this.current()!.number) : 'Orden' },
  ]);

  protected toggleMenu(): void {
    this.menuOpen.update((v) => !v);
  }

  protected run(action: Action): void {
    this.menuOpen.set(false);
    action.run();
  }

  // ---- Abrir y cerrar ------------------------------------------------------------
  protected openDialog(kind: DialogKind, keep?: Partial<Pending>): void {
    const o = this.current();
    if (!o) return;
    this.returnFocus ??= document.activeElement as HTMLElement | null;
    this.menuOpen.set(false);
    this.textError.set(null);
    this.scheduleErrs.set({});
    this.dialogNetwork.set(false);
    this.dialogMessage.set(null);
    this.option.set(keep?.option ?? 'ahora');
    this.marked.set(keep?.marked ?? []);
    if (!keep) this.nextVisit.set(NO_NEXT_VISIT);
    this.nextVisitError.set(null);
    this.text.set(keep?.text ?? (kind === 'finalizar' ? (o.resultSummary ?? '') : ''));
    if (keep?.schedule) this.schedule.set(keep.schedule);
    else if (kind === 'agendar') {
      // Una fecha que ya pasó no se ofrece: hay que elegir otra.
      const past = o.scheduledDate && daysBetween(this.today(), o.scheduledDate) < 0;
      this.schedule.set({
        date: past ? '' : (o.scheduledDate ?? ''),
        start: past ? '' : (o.windowStart ?? ''),
        end: past ? '' : (o.windowEnd ?? ''),
        assigneeId: o.assignee?.id ?? '',
      });
    }
    this.dialog.set(kind);
    setTimeout(() => this.dialogEl()?.nativeElement.focus());
  }

  protected closeDialog(): void {
    if (this.saving()) return;
    this.dialog.set(null);
    this.pending.set(null);
    const back = this.returnFocus;
    this.returnFocus = null;
    setTimeout(() => back?.focus());
  }

  protected onEscape(): void {
    if (this.dialog()) this.closeDialog();
    else this.menuOpen.set(false);
  }

  /** Mantiene el foco dentro del diálogo con Tab. */
  protected trapFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const root = this.dialogEl()?.nativeElement;
    if (!root) return;
    const items = [
      ...root.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href]'),
    ].filter((el) => !el.hasAttribute('disabled'));
    if (!items.length) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  protected toggleMarked(id: string): void {
    this.textError.set(null);
    this.marked.update((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id],
    );
  }

  protected onText(value: string): void {
    this.text.set(value);
    this.textError.set(null);
  }

  // ---- Confirmar ------------------------------------------------------------------
  protected async confirm(): Promise<void> {
    const kind = this.dialog();
    const o = this.current();
    if (!kind || !o || this.saving()) return;

    if (kind === 'conflicto') {
      const p = this.pending();
      if (!p) return this.closeDialog();
      this.dialog.set(p.kind);
      this.option.set(p.option);
      this.marked.set(p.marked);
      this.text.set(p.text);
      this.schedule.set(p.schedule);
      return this.confirm();
    }

    const text = this.text().trim();
    if (kind === 'agendar') {
      const errs = scheduleErrors(this.schedule(), true);
      this.scheduleErrs.set(errs);
      if (Object.keys(errs).length) return;
    }
    if (kind === 'aprobo' && this.option() === 'otro') {
      this.openDialog('agendar');
      return;
    }
    if (kind === 'pausar' || kind === 'aprobacion' || kind === 'cancelar' || kind === 'finalizar') {
      if (!text) {
        this.textError.set(
          kind === 'finalizar' ? 'Contá qué se hizo para poder finalizar.' : 'Escribí el motivo.',
        );
        return;
      }
    }
    if (kind === 'finalizar') {
      const missing = this.missingSteps().filter((c) => !this.marked().includes(c.id));
      if (missing.length) {
        this.textError.set('Marcá los pasos obligatorios que se hicieron.');
        return;
      }
      if (this.nextVisit().choice === 'otra' && !this.nextVisit().date) {
        this.nextVisitError.set('Elegí la fecha o quitá la sugerencia.');
        return;
      }
    }

    this.saving.set(true);
    this.dialogNetwork.set(false);
    this.dialogMessage.set(null);
    const who = o.assignee?.displayName.split(' ')[0];
    try {
      let updated: WorkOrder;
      let message: string;
      switch (kind) {
        case 'agendar': {
          const v = this.schedule();
          const body: ScheduleInput & { version: number } = {
            version: o.version,
            scheduledDate: v.date,
            windowStart: v.start || null,
            windowEnd: v.end || null,
            assigneeId: v.assigneeId,
          };
          updated = await firstValueFrom(
            this.http.put<WorkOrder>(`${API}/work-orders/${o.id}/schedule`, body),
          );
          const name = updated.assignee?.displayName.split(' ')[0];
          message = `Visita agendada. ${name} ya la ve en su celular.`;
          break;
        }
        case 'quitar':
          updated = await this.transition(o, 'DRAFT');
          message = 'La orden quedó sin agendar.';
          break;
        case 'pausar':
          updated = await this.transition(o, 'ON_HOLD', text);
          message = 'La visita quedó en pausa.';
          break;
        case 'aprobacion':
          updated = await this.transition(o, 'WAITING_APPROVAL', text);
          message = 'La orden espera la respuesta del cliente.';
          break;
        case 'cancelar':
          updated = await this.transition(o, 'CANCELLED', text);
          message = 'Orden cancelada.';
          break;
        case 'aprobo':
          updated = await this.transition(o, 'IN_PROGRESS');
          message = `La visita sigue en curso.${who ? ` ${who} ya lo ve en su celular.` : ''}`;
          break;
        case 'finalizar': {
          // Pasos y resultado no usan versión: reintentar no duplica nada.
          for (const id of this.marked()) {
            await firstValueFrom(
              this.http.put(`${API}/work-orders/${o.id}/checklist/${id}`, { done: true }),
            );
          }
          await firstValueFrom(
            this.http.put(`${API}/work-orders/${o.id}/report`, { resultSummary: text }),
          );
          const next = o.equipment ? nextVisitInput(this.nextVisit()) : null;
          updated = await this.transition(o, 'COMPLETED', undefined, next ?? undefined);
          const due = next ? nextVisitDate(this.nextVisit(), this.today()) : '';
          message = `Orden finalizada. Ya está en el historial del equipo.${due ? ` Mantenimiento sugerido para el ${planDate(due, this.today())}.` : ''}`;
          break;
        }
      }
      this.order.value.set(updated);
      this.saving.set(false);
      this.closeDialog();
      this.flash.showNow(message);
    } catch (error) {
      this.saving.set(false);
      await this.handleError(error, kind);
    }
  }

  private transition(
    o: WorkOrder,
    to: WorkOrderStatus,
    reason?: string,
    nextMaintenance?: NextMaintenanceInput,
  ): Promise<WorkOrder> {
    return firstValueFrom(
      this.http.post<WorkOrder>(`${API}/work-orders/${o.id}/transitions`, {
        version: o.version,
        to,
        ...(reason ? { reason } : {}),
        ...(nextMaintenance ? { nextMaintenance } : {}),
      }),
    );
  }

  /** Empezar o retomar: sin diálogo, un toque. */
  private async quick(to: WorkOrderStatus, message: string): Promise<void> {
    const o = this.current();
    if (!o || this.busy()) return;
    this.busy.set(true);
    this.pageError.set(null);
    try {
      this.order.value.set(await this.transition(o, to));
      this.flash.showNow(message);
    } catch (error) {
      const code = apiErrorCode(error);
      if (error instanceof HttpErrorResponse && error.status === 0)
        this.pageError.set('No se guardó: se cortó la conexión. Probá de nuevo.');
      else {
        this.pageError.set(
          code === 'WORK_ORDER_CHANGED'
            ? 'Otra persona cambió esta orden recién. Ya ves cómo quedó: revisala y volvé a intentar.'
            : 'No se pudo hacer ese cambio. Ya ves cómo quedó la orden.',
        );
        this.order.reload();
      }
    } finally {
      this.busy.set(false);
    }
  }

  private async handleError(error: unknown, kind: DialogKind): Promise<void> {
    const code = apiErrorCode(error);
    const fields = apiFieldErrors(error);
    if (code === 'WORK_ORDER_CHANGED' && kind !== 'conflicto') {
      this.pending.set({
        kind: kind as Pending['kind'],
        text: this.text(),
        schedule: this.schedule(),
        marked: this.marked(),
        option: this.option(),
      });
      const fresh = await this.refresh();
      const last = fresh?.events[fresh.events.length - 1];
      this.conflictText.set(
        last
          ? `${last.actor.displayName} la cambió ${momentText(last.createdAt, this.tz(), this.today())}, mientras vos la mirabas.`
          : 'La cambiaron mientras vos la mirabas.',
      );
      this.dialog.set('conflicto');
      setTimeout(() => this.dialogEl()?.nativeElement.focus());
      return;
    }
    if (fields['assigneeId']) {
      this.scheduleErrs.set({ assignee: 'Esa persona ya no puede recibir visitas. Elegí otra.' });
      return;
    }
    const next = Object.keys(fields).find((k) => k.startsWith('nextMaintenance'));
    if (next) {
      this.nextVisitError.set(fields[next]?.[0] ?? 'Revisá la fecha sugerida.');
      return;
    }
    if (fields['reason'] || fields['resultSummary']) {
      this.textError.set('Revisá el texto: es demasiado largo.');
      return;
    }
    if (Object.keys(fields).length && kind === 'agendar') {
      this.scheduleErrs.set({ date: 'Revisá la fecha y el horario.' });
      return;
    }
    const messages: Record<string, string> = {
      INVALID_TRANSITION:
        'La orden cambió de estado y este paso ya no se puede hacer. Cerrá y mirá cómo quedó.',
      TRANSITION_NOT_ALLOWED: 'Este paso ya no se puede hacer. Cerrá y mirá cómo quedó la orden.',
      WORK_ORDER_CLOSED: 'La orden ya está cerrada.',
      WORK_NOT_STARTED: 'La visita todavía no empezó.',
      CHECKLIST_INCOMPLETE: 'Faltan pasos obligatorios por marcar.',
      RESULT_REQUIRED: 'Contá qué se hizo para poder finalizar.',
      SCHEDULE_REQUIRED: 'Elegí la fecha y quién va.',
      WORK_ORDER_NOT_FOUND: 'Esta orden ya no existe.',
    };
    if (code && messages[code]) {
      this.dialogMessage.set(messages[code]);
      void this.refresh();
      return;
    }
    // Sin respuesta útil: se cortó la conexión o falló el servidor. Lo escrito queda.
    this.dialogNetwork.set(true);
  }

  /** Vuelve a leer la orden (después de un conflicto). */
  private async refresh(): Promise<WorkOrder | null> {
    try {
      const fresh = await firstValueFrom(
        this.http.get<WorkOrder>(`${API}/work-orders/${this.orderId()}`),
      );
      this.order.value.set(fresh);
      return fresh;
    } catch {
      return null;
    }
  }
}
