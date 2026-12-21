import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { firstValueFrom, type Observable } from 'rxjs';
import { API, apiErrorCode, apiFieldErrors } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { Icon } from '../../shared/ui/icon';
import { customerIcon, equipmentTitle, PAGE_SIZE } from '../business/business';
import { listQuery, pageNumber } from '../business/list-query';
import { LoadError, Loading } from '../business/states';
import { StatusBadge, team, tenantToday } from '../work-orders/order-ui';
import {
  EMPTY_SCHEDULE,
  type ScheduleErrors,
  ScheduleFields,
  scheduleErrors,
  type ScheduleValue,
} from '../work-orders/schedule-fields';
import { addDays, orderNumber, whenText, type WorkOrderSummary } from '../work-orders/work-orders';
import {
  addMonths,
  type ContactChannel,
  type ContactInput,
  contactPerson,
  contactText,
  DISMISS_REASONS,
  dismissReason,
  dueText,
  firstName,
  type MaintenanceGroup,
  type MaintenanceList,
  type MaintenancePlan,
  type MaintenanceView,
  planDate,
  planRef,
  siteLine,
  groupWarnings,
  type GroupWarning,
  suggestedMessage,
  whatsappUrl,
} from './maintenance';
import { MaintenanceBadge, TimingMark } from './maintenance-ui';

type SheetKind = 'contactar' | 'registrar' | 'confirmar' | 'listo' | 'fecha' | 'descartar';

interface Sheet {
  kind: SheetKind;
  siteId: string;
  /** Contactar: 1 = mensaje, 2 = qué contestó. */
  step: 1 | 2;
  /** Plan de «Cambiar fecha» y «Descartar». */
  planId: string | null;
  /** Confirmar después de un contacto: queda registrado como «Confirmó». */
  from: '' | 'contacto' | 'registro';
}

type Answer = '' | 'NO_ANSWER' | 'CALL_BACK' | 'CONFIRMED' | 'DECLINED';

const VIEWS: readonly { id: MaintenanceView; slug: string; label: string; help: string }[] = [
  {
    id: 'TO_CONTACT',
    slug: '',
    label: 'Para contactar',
    help: 'Vencidos y los que vencen en los próximos 30 días, sin confirmar ni descartar.',
  },
  {
    id: 'LATER',
    slug: 'adelante',
    label: 'Más adelante',
    help: 'Vencen dentro de más de 30 días. Si el cliente los quiere antes, podés contactarlo igual.',
  },
  {
    id: 'CONFIRMED',
    slug: 'confirmados',
    label: 'Confirmados',
    help: 'El cliente dijo que sí y hay una orden creada. Solo lectura.',
  },
  {
    id: 'DISMISSED',
    slug: 'descartados',
    label: 'Descartados',
    help: 'No se va a hacer. Para retomarlo, sugerí una fecha nueva desde la ficha del equipo.',
  },
];

const ANSWERS: readonly { value: Exclude<Answer, ''>; label: string; help: string }[] = [
  { value: 'NO_ANSWER', label: 'No contestó', help: 'Queda como contactado.' },
  { value: 'CALL_BACK', label: 'Volver a llamar', help: 'Queda como contactado, con tu nota.' },
  { value: 'CONFIRMED', label: 'Confirmó', help: 'En el paso siguiente creás la visita.' },
  { value: 'DECLINED', label: 'No quiere', help: 'Lo descartás con el motivo.' },
];

const NEW_DATES = [
  { value: '1', label: 'En 1 mes' },
  { value: '3', label: 'En 3 meses' },
  { value: '6', label: 'En 6 meses' },
  { value: 'otra', label: 'Otra fecha' },
] as const;

const CHANNEL_OPTIONS: readonly { value: ContactChannel; label: string }[] = [
  { value: 'PHONE', label: 'Teléfono' },
  { value: 'WHATSAPP', label: 'WhatsApp' },
  { value: 'OTHER', label: 'Otro' },
];

const NOTE_MAX = 500;

/**
 * Mantenimientos (diseño «Mantenimientos», Hito 4): a quién escribirle, por
 * cliente y sede. Ciclo arma el mensaje y abre WhatsApp; lo manda la persona y
 * después anota qué le contestaron. Confirmar crea una orden por equipo.
 */
@Component({
  selector: 'ciclo-maintenance-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    Icon,
    Loading,
    LoadError,
    MaintenanceBadge,
    TimingMark,
    ScheduleFields,
    StatusBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './maintenance.page.html',
  host: {
    class: 'flex flex-col gap-5 lg:gap-6',
    '(document:keydown.escape)': 'onEscape()',
    '(document:click)': 'onDocumentClick($event)',
  },
})
export class MaintenancePage {
  private readonly http = inject(HttpClient);
  private readonly context = inject(TenantContextService);
  private readonly session = inject(SessionService);
  protected readonly today = tenantToday();
  protected readonly people = team();

  /** Query params: `?vista=&q=&vence=&pagina=` y, desde la ficha del equipo, `?sede=&hoja=&plan=`. */
  readonly vista = input<string>();
  readonly q = input<string>();
  readonly vence = input<string>();
  readonly pagina = input<string>();
  readonly sede = input<string>();
  readonly hoja = input<string>();
  readonly plan = input<string>();

  protected readonly views = VIEWS;
  protected readonly answers = ANSWERS;
  protected readonly reasons = DISMISS_REASONS;
  protected readonly newDates = NEW_DATES;
  protected readonly channels = CHANNEL_OPTIONS;
  protected readonly noteMax = NOTE_MAX;
  protected readonly orderNumber = orderNumber;
  protected readonly customerIcon = customerIcon;

  protected readonly search = listQuery(this.q);
  protected readonly view = computed(
    () => VIEWS.find((v) => v.slug === (this.vista() ?? ''))?.id ?? 'TO_CONTACT',
  );
  protected readonly viewInfo = computed(() => VIEWS.find((v) => v.id === this.view())!);
  protected readonly timing = computed(() =>
    this.view() === 'TO_CONTACT' && (this.vence() === 'vencidos' || this.vence() === 'proximos')
      ? this.vence()!
      : '',
  );
  private readonly page = computed(() => pageNumber(this.pagina()));
  private readonly term = computed(() => (this.q() ?? '').trim());

  protected readonly list = httpResource<MaintenanceList>(() => ({
    url: `${API}/maintenance-plans`,
    params: {
      view: this.view(),
      page: this.page(),
      pageSize: PAGE_SIZE,
      ...(this.term() ? { search: this.term() } : {}),
      ...(this.timing() ? { timing: this.timing() === 'vencidos' ? 'OVERDUE' : 'UPCOMING' } : {}),
    },
  }));

  /** Última respuesta: mientras llega la siguiente se sigue mostrando (sin parpadeo al buscar). */
  private readonly data = linkedSignal<MaintenanceList | undefined, MaintenanceList | undefined>({
    source: () => (this.list.hasValue() ? this.list.value() : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });

  protected readonly state = computed(() => {
    if (this.list.error() && !this.data()) return 'error';
    const d = this.data();
    if (!d) return 'loading';
    const c = d.counts;
    if (c.toContact + c.later + c.confirmed + c.dismissed === 0) return 'empty';
    if (d.total === 0) return this.term() || this.timing() ? 'no-results' : 'empty-view';
    return 'ready';
  });

  protected readonly tabs = computed(() => {
    const c = this.data()?.counts;
    const n: Record<MaintenanceView, number | null> = {
      TO_CONTACT: c?.toContact ?? null,
      LATER: c?.later ?? null,
      CONFIRMED: c?.confirmed ?? null,
      DISMISSED: c?.dismissed ?? null,
    };
    return VIEWS.map((v) => ({ ...v, count: n[v.id], selected: v.id === this.view() }));
  });

  protected readonly open = computed(() => this.view() === 'TO_CONTACT' || this.view() === 'LATER');

  protected readonly countText = computed(() => {
    const d = this.data();
    if (!d) return '';
    const g = d.total === 1 ? '1 cliente' : `${d.total} clientes`;
    const e = d.plansTotal === 1 ? '1 equipo' : `${d.plansTotal} equipos`;
    return `${g} · ${e}`;
  });

  protected readonly emptyView = computed(() => {
    const next = this.data()?.nextLater;
    switch (this.view()) {
      case 'TO_CONTACT':
        return {
          title: 'Ningún mantenimiento vence en los próximos 30 días',
          text: next
            ? `El próximo es ${equipmentTitle(next.equipment)} de ${next.customerName}, el ${planDate(next.dueOn, this.today())}.`
            : 'Cuando se acerque una fecha, lo vas a ver acá.',
          later: !!next,
        };
      case 'LATER':
        return {
          title: 'Nada más adelante',
          text: 'Los mantenimientos que vencen dentro de más de 30 días aparecen acá.',
          later: false,
        };
      case 'CONFIRMED':
        return {
          title: 'Todavía no hay confirmados',
          text: 'Cuando un cliente diga que sí, la visita que crees queda acá con su orden.',
          later: false,
        };
      default:
        return {
          title: 'No descartaste ninguno',
          text: 'Si un cliente no quiere el mantenimiento, lo descartás con el motivo y queda acá.',
          later: false,
        };
    }
  });

  protected readonly groups = computed(() => {
    const d = this.data();
    if (!d) return [];
    const today = this.today();
    const tz = this.context.tenant()?.timezone;
    return d.items.map((g) => ({
      g,
      id: g.site.id,
      icon: customerIcon(g.customer.type),
      site: siteLine(g),
      phone: g.customer.contactPhone || 'Sin teléfono cargado',
      hasPhone: !!g.customer.contactPhone,
      last: g.lastContact
        ? `Último contacto: ${contactText(g.lastContact, today, tz)}`
        : 'Sin contactos todavía',
      warnings: this.open() ? this.warnings(g, false) : [],
      rows: g.plans.map((p) => this.row(p)),
      offer:
        this.open() && g.offer.length
          ? g.offer
              .map(
                (p) =>
                  `${equipmentTitle(p.equipment)}${p.equipment.location ? ', ' + p.equipment.location.toLowerCase() : ''} (sugerido para el ${planDate(p.dueOn, today)})`,
              )
              .join('; ')
          : '',
    }));
  });

  protected readonly paging = computed(() => {
    const d = this.data();
    if (!d || d.total <= d.pageSize) return null;
    const last = Math.ceil(d.total / d.pageSize);
    return {
      prev: d.page > 1 ? String(d.page - 1) : null,
      next: d.page < last ? String(d.page + 1) : null,
      text: `Página ${d.page} de ${last}`,
    };
  });

  // ---- Menús («Más» del grupo y «⋮» de cada equipo) --------------------------------

  protected readonly menu = signal<string | null>(null);

  protected toggleMenu(id: string, event: Event): void {
    event.stopPropagation();
    this.menu.update((m) => (m === id ? null : id));
  }

  protected onDocumentClick(event: Event): void {
    if (!this.menu()) return;
    const target = event.target as HTMLElement | null;
    if (!target?.closest('[data-menu]')) this.menu.set(null);
  }

  // ---- Aviso de la pantalla --------------------------------------------------------

  protected readonly notice = signal<{
    tone: 'ok' | 'info';
    text: string;
    resume?: Sheet;
  } | null>(null);

  // ---- Hoja ------------------------------------------------------------------------

  protected readonly sheet = signal<Sheet | null>(null);
  /** Los abiertos de la sede, leídos al abrir (con su versión actual). */
  protected readonly group = signal<MaintenanceGroup | null>(null);
  protected readonly loadingSheet = signal(false);
  protected readonly selected = signal<string[]>([]);
  protected readonly message = signal<string | null>(null);
  protected readonly answer = signal<Answer>('');
  protected readonly channel = signal<ContactChannel>('PHONE');
  protected readonly contactDay = signal('');
  protected readonly note = signal('');
  protected readonly reason = signal('');
  protected readonly reasonText = signal('');
  protected readonly description = signal('Mantenimiento preventivo sugerido.');
  protected readonly descriptionError = signal<string | null>(null);
  protected readonly schedule = signal<ScheduleValue>(EMPTY_SCHEDULE);
  protected readonly scheduleErrs = signal<ScheduleErrors>({});
  protected readonly newDate = signal<'' | '1' | '3' | '6' | 'otra'>('');
  protected readonly otherDate = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly network = signal(false);
  /** Otra persona cambió el plan mientras la hoja estaba abierta. */
  protected readonly conflict = signal<string | null>(null);
  protected readonly created = signal<WorkOrderSummary[]>([]);
  protected readonly copied = signal(false);

  private readonly sheetEl = viewChild<ElementRef<HTMLElement>>('sheetEl');
  private returnFocus: HTMLElement | null = null;

  /** Todos los de la sede que se pueden elegir: los que vencen y los que se ofrecen. */
  private readonly candidates = computed(() => {
    const g = this.group();
    return g ? [...g.plans, ...g.offer] : [];
  });
  protected readonly chosen = computed(() =>
    this.candidates().filter((p) => this.selected().includes(p.id)),
  );
  protected readonly target = computed(() => {
    const id = this.sheet()?.planId;
    return id ? (this.candidates().find((p) => p.id === id) ?? null) : null;
  });

  protected readonly suggested = computed(() => {
    const g = this.group();
    if (!g) return '';
    const chosen = this.selected();
    return suggestedMessage({
      contactName: contactPerson(g.customer),
      senderName: this.session.me()?.user.displayName ?? '',
      companyName: this.context.tenant()?.name ?? '',
      main: g.plans.filter((p) => chosen.includes(p.id)),
      extra: g.offer.filter((p) => chosen.includes(p.id)),
      today: this.today(),
    });
  });
  protected readonly text = computed(() => this.message() ?? this.suggested());
  protected readonly waUrl = computed(() => {
    const phone = this.group()?.customer.contactPhone;
    return phone ? whatsappUrl(phone, this.text()) : null;
  });

  protected readonly sheetInfo = computed(() => {
    const s = this.sheet();
    const g = this.group();
    if (!s || !g) return null;
    const person = firstName(contactPerson(g.customer));
    const titles: Record<SheetKind, string> = {
      contactar:
        s.step === 2 ? `¿Cómo te fue con ${person}?` : `Contactar a ${g.customer.displayName}`,
      registrar: 'Registrar un contacto',
      confirmar: 'Crear la visita',
      listo: `${person} confirmó`,
      fecha: 'Cambiar la fecha sugerida',
      descartar: 'Descartar el mantenimiento',
    };
    const t = this.target();
    const subtitle =
      (s.kind === 'fecha' || s.kind === 'descartar') && t
        ? `${equipmentTitle(t.equipment)}${t.equipment.location ? ', ' + t.equipment.location.toLowerCase() : ''} · ${g.customer.displayName}`
        : `${g.customer.displayName} · ${g.site.name ? `${g.site.name}, ${g.site.locality}` : g.site.locality}`;
    return {
      title: titles[s.kind],
      subtitle,
      person: contactPerson(g.customer),
      phone: g.customer.contactPhone,
      customerId: g.customer.id,
      warnings: s.kind === 'contactar' && s.step === 1 ? this.warnings(g, true) : [],
    };
  });

  protected readonly equipmentChoices = computed(() => {
    const g = this.group();
    if (!g) return [];
    return this.candidates().map((p) => ({
      p,
      id: `eq-${p.id}`,
      label: `${equipmentTitle(p.equipment)}${p.equipment.location ? ', ' + p.equipment.location.toLowerCase() : ''}`,
      due: `Sugerido para el ${planDate(p.dueOn, this.today())}`,
      offer: !g.plans.includes(p),
      on: this.selected().includes(p.id),
    }));
  });

  protected readonly cta = computed(() => {
    const s = this.sheet();
    if (this.saving()) return 'Guardando…';
    if (this.network()) return 'Reintentar';
    switch (s?.kind) {
      case 'confirmar': {
        const v = this.schedule();
        return v.date && v.assigneeId ? 'Agendar visita' : 'Crear sin agendar';
      }
      case 'fecha':
        return 'Guardar fecha';
      case 'descartar':
        return 'Descartar';
      default:
        return this.answer() === 'CONFIRMED'
          ? 'Seguir: crear la visita'
          : this.answer() === 'DECLINED'
            ? 'Guardar y descartar'
            : 'Guardar contacto';
    }
  });

  protected readonly confirmSummary = computed(() => {
    const n = this.chosen().length;
    return {
      title:
        n === 1
          ? 'Se va a crear 1 orden de mantenimiento preventivo'
          : `Se van a crear ${n} órdenes de mantenimiento preventivo`,
      sub:
        n === 1
          ? 'Queda en el historial del equipo.'
          : 'Una por equipo, para la misma visita. Cada una queda en el historial de su equipo.',
    };
  });

  protected readonly createdRows = computed(() => {
    const today = this.today();
    return this.created().map((o) => ({
      o,
      label: `${equipmentTitle(o.equipment!)}${o.equipment?.location ? ', ' + o.equipment.location.toLowerCase() : ''}`,
      when: o.scheduledDate
        ? `${whenText(o, today)} · ${o.assignee?.displayName ?? 'Sin asignar'}`
        : 'Sin fecha ni técnico: la agendás desde la orden.',
    }));
  });

  protected readonly newDateOptions = computed(() =>
    NEW_DATES.map((o) => ({
      ...o,
      hint:
        o.value === 'otra'
          ? 'Elegís el día'
          : planDate(addMonths(this.today(), Number(o.value)), this.today()),
    })),
  );
  protected readonly pickedDate = computed(() => {
    const k = this.newDate();
    if (k === 'otra') return this.otherDate();
    return k ? addMonths(this.today(), Number(k)) : '';
  });
  protected readonly tomorrow = computed(() => addDays(this.today(), 1));

  constructor() {
    // Desde la ficha del equipo: `?sede=…&hoja=contactar|fecha|descartar&plan=…`.
    effect(() => {
      const site = this.sede();
      const kind = this.hoja();
      if (!site || !kind) return;
      untracked(() => {
        if (kind === 'contactar' || kind === 'fecha' || kind === 'descartar')
          void this.openSheet(kind, site, this.plan() ?? null);
        this.search.set({ sede: null, hoja: null, plan: null });
      });
    });
  }

  // ---- Filas y avisos --------------------------------------------------------------

  private row(p: MaintenancePlan) {
    const today = this.today();
    const confirmed = p.confirmedWorkOrder;
    return {
      p,
      title: equipmentTitle(p.equipment),
      place: p.equipment.location ?? '',
      due: dueText(p, today),
      open: p.status === 'PENDING' || p.status === 'CONTACTED',
      order: confirmed
        ? `Orden ${orderNumber(confirmed.number)}${confirmed.scheduledDate ? ' · ' + whenText(confirmed, today).toLowerCase() : ''}`
        : '',
      reason: p.status === 'DISMISSED' && p.dismissReason ? `«${p.dismissReason}»` : '',
      menuId: `p:${p.id}`,
      label: `Más acciones: ${equipmentTitle(p.equipment)}${p.equipment.location ? ', ' + p.equipment.location : ''}`,
    };
  }

  /** «Contactado hace 2 días…» y «Tiene una visita abierta: #0007, hoy…». */
  private warnings(g: MaintenanceGroup, inSheet: boolean): GroupWarning[] {
    return groupWarnings(g, this.today(), inSheet, this.context.tenant()?.timezone);
  }

  // ---- Pestañas y filtros ----------------------------------------------------------

  protected selectView(slug: string): void {
    this.menu.set(null);
    this.search.set({ vista: slug || null, pagina: null, vence: null });
  }

  protected setTiming(value: string): void {
    this.search.set({ vence: value || null, pagina: null });
  }

  protected clearFilters(): void {
    this.search.clear({ vence: null });
  }

  protected link(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', ...path];
  }

  // ---- Abrir y cerrar la hoja ------------------------------------------------------

  protected async openSheet(
    kind: 'contactar' | 'registrar' | 'confirmar' | 'fecha' | 'descartar',
    siteId: string,
    planId: string | null = null,
  ): Promise<void> {
    this.menu.set(null);
    this.notice.set(null);
    this.returnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.reset();
    this.sheet.set({ kind, siteId, step: 1, planId, from: '' });
    this.channel.set(kind === 'registrar' ? 'PHONE' : 'WHATSAPP');
    this.loadingSheet.set(true);
    try {
      await this.loadGroup(siteId);
      const g = this.group();
      this.selected.set(planId ? [planId] : (g?.plans.map((p) => p.id) ?? []));
    } catch {
      this.network.set(true);
    } finally {
      this.loadingSheet.set(false);
      setTimeout(() => this.sheetEl()?.nativeElement.focus());
    }
  }

  private async loadGroup(siteId: string): Promise<void> {
    const res = await firstValueFrom(
      this.http.get<{ group: MaintenanceGroup }>(`${API}/maintenance-plans/sites/${siteId}`),
    );
    this.group.set(res.group);
  }

  private reset(): void {
    this.group.set(null);
    this.selected.set([]);
    this.message.set(null);
    this.answer.set('');
    this.contactDay.set(this.today());
    this.note.set('');
    this.reason.set('');
    this.reasonText.set('');
    this.description.set('Mantenimiento preventivo sugerido.');
    this.descriptionError.set(null);
    this.schedule.set(EMPTY_SCHEDULE);
    this.scheduleErrs.set({});
    this.newDate.set('');
    this.otherDate.set('');
    this.error.set(null);
    this.network.set(false);
    this.conflict.set(null);
    this.created.set([]);
    this.copied.set(false);
  }

  /** Cerrar después de abrir WhatsApp sin anotar nada: se avisa y se puede retomar. */
  protected closeSheet(quiet = false): void {
    if (this.saving()) return;
    const s = this.sheet();
    const g = this.group();
    if (!quiet && s?.kind === 'contactar' && s.step === 2 && !this.conflict()) {
      this.notice.set({
        tone: 'info',
        text: `No registramos nada del contacto con ${g?.customer.displayName ?? 'el cliente'}.`,
        resume: s,
      });
    }
    this.sheet.set(null);
    const back = this.returnFocus;
    this.returnFocus = null;
    setTimeout(() => (back?.isConnected ? back : document.getElementById('m-titulo'))?.focus());
  }

  protected async resume(s: Sheet): Promise<void> {
    this.notice.set(null);
    await this.openSheet('contactar', s.siteId);
    this.sheet.update((x) => (x ? { ...x, step: 2 } : x));
  }

  protected onEscape(): void {
    if (this.sheet()) this.closeSheet();
    else this.menu.set(null);
  }

  /** Mantiene el foco dentro de la hoja con Tab. */
  protected trapFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const root = this.sheetEl()?.nativeElement;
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

  private go(patch: Partial<Sheet>): void {
    this.sheet.update((s) => (s ? { ...s, ...patch } : s));
    this.error.set(null);
    this.network.set(false);
    setTimeout(() => this.sheetEl()?.nativeElement.focus());
  }

  // ---- Paso 1: mensaje y WhatsApp --------------------------------------------------

  protected toggle(id: string): void {
    this.error.set(null);
    this.selected.update((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id],
    );
  }

  protected onMessage(value: string): void {
    this.message.set(value === this.suggested() ? null : value);
  }

  protected openedWhatsapp(): void {
    this.go({ step: 2 });
  }

  protected needEquipment(): void {
    this.error.set('Elegí al menos un equipo.');
  }

  protected toRegister(): void {
    this.channel.set('PHONE');
    this.go({ kind: 'registrar' });
  }

  protected backToMessage(): void {
    this.go({ step: 1 });
  }

  protected backToAnswer(): void {
    const from = this.sheet()?.from;
    this.go({ kind: from === 'registro' ? 'registrar' : 'contactar', step: 2 });
  }

  // ---- Guardar ---------------------------------------------------------------------

  protected async submit(): Promise<void> {
    if (this.saving()) return;
    const s = this.sheet();
    if (!s) return;
    switch (s.kind) {
      case 'confirmar':
        return this.confirm();
      case 'fecha':
        return this.reschedule();
      case 'descartar':
        return this.dismiss(false);
      default:
        return this.saveAnswer();
    }
  }

  /** El contacto que se registra junto con la respuesta (canal, día y nota). */
  private contact(withNote = true): ContactInput {
    const s = this.sheet()!;
    const fromRegister = s.kind === 'registrar' || s.from === 'registro';
    const day = this.contactDay();
    const contactedAt =
      fromRegister && day && day !== this.today() ? `${day}T12:00:00.000Z` : undefined;
    const note = this.note().trim();
    return {
      channel: fromRegister ? this.channel() : 'WHATSAPP',
      ...(contactedAt ? { contactedAt } : {}),
      ...(withNote && note ? { note } : {}),
    };
  }

  private async saveAnswer(): Promise<void> {
    if (!this.chosen().length) return this.error.set('Elegí al menos un equipo.');
    const answer = this.answer();
    if (!answer) return this.error.set('Elegí qué te contestó.');
    if (answer === 'CONFIRMED') {
      const s = this.sheet()!;
      this.go({ kind: 'confirmar', from: s.kind === 'registrar' ? 'registro' : 'contacto' });
      return;
    }
    if (answer === 'DECLINED') return this.dismiss(true);
    await this.save(
      () =>
        this.http.post(`${API}/maintenance-plans/contacts`, {
          plans: this.chosen().map(planRef),
          outcome: answer,
          ...this.contact(),
        }),
      `Contacto registrado: ${this.group()!.customer.displayName} · ${ANSWERS.find((a) => a.value === answer)!.label}.`,
    );
  }

  private async dismiss(fromContact: boolean): Promise<void> {
    const choice = this.reason();
    const verb = fromContact ? 'no quiere' : 'lo descartás';
    if (!choice) return this.error.set(`Elegí por qué ${verb}.`);
    const reason = dismissReason(choice, this.reasonText());
    if (!reason) return this.error.set(`Contá por qué ${verb}.`);
    const plans = fromContact ? this.chosen() : this.target() ? [this.target()!] : [];
    const s = this.sheet()!;
    const contact =
      fromContact || s.from ? { contact: { ...this.contact(false), note: reason } } : {};
    await this.save(
      () =>
        this.http.post(`${API}/maintenance-plans/dismiss`, {
          plans: plans.map(planRef),
          reason,
          ...contact,
        }),
      fromContact
        ? `Mantenimiento descartado: ${this.group()!.customer.displayName}. Queda en «Descartados».`
        : 'Mantenimiento descartado. Queda en «Descartados».',
    );
  }

  private async reschedule(): Promise<void> {
    const plan = this.target();
    const date = this.pickedDate();
    if (!date)
      return this.error.set(
        this.newDate() === 'otra' ? 'Elegí la fecha.' : 'Elegí la fecha nueva.',
      );
    if (!plan) return;
    const note = this.note().trim();
    await this.save(
      () =>
        this.http.patch(`${API}/maintenance-plans/${plan.id}`, {
          version: plan.version,
          dueOn: date,
          ...(note ? { note } : {}),
        }),
      `Listo: ${equipmentTitle(plan.equipment)} sugerido para el ${planDate(date, this.today())}.`,
    );
  }

  private async confirm(): Promise<void> {
    const v = this.schedule();
    const errors = scheduleErrors(v, false);
    const description = this.description().trim();
    this.descriptionError.set(description ? null : 'Contá qué hay que hacer.');
    this.scheduleErrs.set(errors);
    if (!description || Object.keys(errors).length) return;
    if (!this.chosen().length) return this.error.set('Elegí al menos un equipo.');
    const s = this.sheet()!;
    this.saving.set(true);
    this.error.set(null);
    this.network.set(false);
    try {
      const res = await firstValueFrom(
        this.http.post<{ workOrders: WorkOrderSummary[] }>(`${API}/maintenance-plans/confirm`, {
          plans: this.chosen().map(planRef),
          description,
          scheduledDate: v.date || null,
          windowStart: v.date ? v.start || null : null,
          windowEnd: v.date ? v.end || null : null,
          assigneeId: v.assigneeId || null,
          ...(s.from ? { contact: this.contact() } : {}),
        }),
      );
      this.created.set(res.workOrders);
      this.go({ kind: 'listo' });
      this.list.reload();
    } catch (error) {
      await this.handleError(error);
    } finally {
      this.saving.set(false);
    }
  }

  private async save(request: () => Observable<unknown>, done: string): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
    this.network.set(false);
    try {
      await firstValueFrom(request());
      this.saving.set(false);
      this.closeSheet(true);
      this.notice.set({ tone: 'ok', text: done });
      this.list.reload();
    } catch (error) {
      await this.handleError(error);
    } finally {
      this.saving.set(false);
    }
  }

  private async handleError(error: unknown): Promise<void> {
    const code = apiErrorCode(error);
    if (code === 'MAINTENANCE_PLAN_CHANGED' || code === 'MAINTENANCE_PLAN_CLOSED') {
      this.conflict.set(
        code === 'MAINTENANCE_PLAN_CLOSED'
          ? 'Otra persona ya lo confirmó o lo descartó mientras vos lo tenías abierto. No guardamos tu respuesta para no duplicarlo.'
          : 'Otra persona lo cambió mientras vos lo tenías abierto. No guardamos tu respuesta para no pisar lo suyo.',
      );
      this.list.reload();
      const s = this.sheet();
      if (s) await this.loadGroup(s.siteId).catch(() => undefined);
      setTimeout(() => this.sheetEl()?.nativeElement.focus());
      return;
    }
    if (error instanceof HttpErrorResponse && error.status === 422) {
      const fields = apiFieldErrors(error);
      const first = Object.values(fields)[0]?.[0];
      this.error.set(
        first ??
          (error.error as { error?: { message?: string } })?.error?.message ??
          'Revisá los datos.',
      );
      return;
    }
    if (error instanceof HttpErrorResponse && error.status === 404) {
      this.error.set('Este mantenimiento ya no está. Cerrá y volvé a abrir la lista.');
      this.list.reload();
      return;
    }
    this.network.set(true);
  }

  /** Después de un conflicto: lo que estabas por guardar, para no perderlo. */
  protected readonly unsaved = computed(() => {
    const parts = [this.note().trim(), this.reasonText().trim()].filter(Boolean);
    return parts.join(' · ');
  });

  protected async copyNote(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.unsaved());
      this.copied.set(true);
    } catch {
      // Sin portapapeles: la nota sigue visible para copiarla a mano.
    }
  }

  protected backToList(): void {
    const g = this.group();
    this.sheet.set(null);
    this.notice.set({
      tone: 'ok',
      text: `${g?.customer.displayName ?? 'El cliente'} confirmó. Ya está en «Confirmados».`,
    });
    this.selectView('confirmados');
    setTimeout(() => document.getElementById('m-titulo')?.focus());
  }

  /** «Split Surrey, dormitorio principal». */
  protected equipmentLabel(p: MaintenancePlan): string {
    const place = p.equipment.location ? `, ${p.equipment.location.toLowerCase()}` : '';
    return `${equipmentTitle(p.equipment)}${place}`;
  }

  protected planDateOf(date: string): string {
    return planDate(date, this.today());
  }
}
