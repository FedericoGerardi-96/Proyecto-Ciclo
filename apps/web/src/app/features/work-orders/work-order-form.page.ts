import { HttpClient, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API, apiErrorCode, apiFieldErrors } from '../../core/api/api';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { Icon } from '../../shared/ui/icon';
import { FlashService } from '../shell/flash.service';
import {
  type Customer,
  type CustomerSummary,
  customerIcon,
  type Equipment,
  type EquipmentSummary,
  equipmentTitle,
  isNotFound,
  type Page,
  shortAddress,
  type SiteDetail,
  siteTitle,
} from '../business/business';
import { type Crumb, Crumbs } from '../business/crumbs';
import { ErrorSummary, type FieldError, focusErrorSummary } from '../business/error-summary';
import { LoadError, Loading, NotFound } from '../business/states';
import { team, tenantToday } from './order-ui';
import {
  EMPTY_SCHEDULE,
  ScheduleFields,
  scheduleErrors,
  type ScheduleValue,
} from './schedule-fields';
import {
  CHECKLIST_PREVIEW,
  type CreateWorkOrderInput,
  isClosed,
  OPEN_STATUSES,
  orderNumber,
  type Priority,
  PRIORITIES,
  type ServiceType,
  SERVICES,
  whenText,
  type WorkOrder,
  type WorkOrderSummary,
} from './work-orders';

interface PickedSite {
  id: string;
  customerId: string;
  customerName: string;
  title: string;
  address: string;
}

/** Equipo elegido: un id, «por identificar» o todavía nada. */
const UNKNOWN = 'none';
const DESCRIPTION_MAX = 2000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Nueva orden / editar orden (diseño Órdenes, vistas «nueva» y «editar»):
 * 1. ¿Dónde? (cliente, sede y equipo), 2. ¿Qué hay que hacer?, 3. ¿Cuándo y
 * quién? (solo en el alta; con fecha y técnico queda agendada). Se puede
 * llegar con la sede, el equipo, el técnico o el día ya elegidos.
 */
@Component({
  selector: 'ciclo-work-order-form-page',
  imports: [RouterLink, Icon, Crumbs, ErrorSummary, Loading, LoadError, NotFound, ScheduleFields],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './work-order-form.page.html',
  host: { class: 'flex max-w-[800px] flex-col gap-5 lg:gap-6' },
})
export class WorkOrderFormPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly flash = inject(FlashService);
  private readonly context = inject(TenantContextService);
  private readonly today = tenantToday();
  protected readonly people = team();

  /** Edición (`ordenes/:orderId/editar`). */
  readonly orderId = input<string>();
  /** Alta con datos elegidos (`?sede=`, `?equipo=`, `?tecnico=`, `?fecha=`). */
  readonly sede = input<string>();
  readonly equipo = input<string>();
  readonly tecnico = input<string>();
  readonly fecha = input<string>();
  protected readonly editing = computed(() => !!this.orderId());

  protected readonly services = SERVICES;
  protected readonly priorities = PRIORITIES;
  protected readonly descriptionMax = DESCRIPTION_MAX;

  // ---- Valores ---------------------------------------------------------------
  protected readonly site = signal<PickedSite | null>(null);
  protected readonly equipmentId = signal<string>('');
  protected readonly service = signal<ServiceType | ''>('');
  protected readonly description = signal('');
  protected readonly priority = signal<Priority>('NORMAL');
  protected readonly schedule = signal<ScheduleValue>(EMPTY_SCHEDULE);
  protected readonly showSteps = signal(false);

  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly networkError = signal(false);
  /** Respuesta de la API que no es de un campo (por ejemplo, otra persona la cambió). */
  protected readonly serverMessage = signal<string | null>(null);
  private readonly serverFields = signal<Record<string, string[]>>({});

  // ---- Datos iniciales ---------------------------------------------------------
  protected readonly order = httpResource<WorkOrder>(() =>
    this.orderId() ? `${API}/work-orders/${this.orderId()}` : undefined,
  );
  private readonly fromEquipment = httpResource<Equipment>(() =>
    !this.editing() && this.equipo() ? `${API}/equipment/${this.equipo()}` : undefined,
  );
  /** Sede pedida en el link, o la del equipo pedido. */
  private readonly initialSiteId = computed(() => {
    if (this.editing()) return undefined;
    if (this.equipo())
      return this.fromEquipment.hasValue() ? this.fromEquipment.value().site.id : undefined;
    return this.sede();
  });
  private readonly fromSite = httpResource<SiteDetail>(() =>
    this.initialSiteId() ? `${API}/sites/${this.initialSiteId()}` : undefined,
  );

  protected readonly loadState = computed(() => {
    if (this.editing()) {
      if (this.order.error()) return isNotFound(this.order.error()) ? 'not-found' : 'error';
      if (!this.order.hasValue()) return 'loading';
      return isClosed(this.order.value().status) ? 'closed' : 'ready';
    }
    // Un link con una sede o un equipo que no existe no frena el alta: se elige otro.
    // Mientras llega la sede o el equipo del link, todavía no se ofrece elegir otro.
    const pending = [
      {
        error: this.fromEquipment.error(),
        ok: this.fromEquipment.hasValue(),
        wanted: !!this.equipo(),
      },
      {
        error: this.fromSite.error(),
        ok: this.fromSite.hasValue(),
        wanted: !!this.initialSiteId(),
      },
    ];
    for (const { error, ok, wanted } of pending) {
      if (error) {
        if (!isNotFound(error)) return 'error';
      } else if (wanted && !ok) return 'loading';
    }
    return 'ready';
  });

  // ---- Elegir sede -------------------------------------------------------------
  protected readonly pickText = signal('');
  private readonly pickTerm = signal('');
  private pickTimer: ReturnType<typeof setTimeout> | undefined;
  protected readonly pickCustomerId = signal<string | null>(null);
  /** Tocó «Cambiar»: la sede del link deja de contar. */
  private readonly changedSite = signal(false);

  protected readonly customers = httpResource<Page<CustomerSummary>>(() =>
    !this.editing() &&
    !this.site() &&
    !this.pickCustomerId() &&
    this.loadState() === 'ready' &&
    (!this.fromSite.hasValue() || this.changedSite())
      ? {
          url: `${API}/customers`,
          params: { pageSize: 5, ...(this.pickTerm() ? { search: this.pickTerm() } : {}) },
        }
      : undefined,
  );
  protected readonly pickCustomer = httpResource<Customer>(() =>
    this.pickCustomerId() && !this.site() ? `${API}/customers/${this.pickCustomerId()}` : undefined,
  );

  protected readonly pickResults = computed(() =>
    this.customers.hasValue()
      ? this.customers.value().items.map((c) => ({
          id: c.id,
          name: c.displayName,
          icon: customerIcon(c.type),
          detail:
            [c.contactPhone, c.localities.join(' · ')].filter(Boolean).join(' · ') || 'Sin sedes',
          hasSites: c.siteCount > 0,
        }))
      : [],
  );

  // ---- Equipos de la sede --------------------------------------------------------
  protected readonly siteEquipment = httpResource<Page<EquipmentSummary>>(() =>
    this.site()
      ? { url: `${API}/equipment`, params: { siteId: this.site()!.id, pageSize: 100 } }
      : undefined,
  );
  protected readonly equipmentOptions = computed(() => {
    const list = this.siteEquipment.hasValue() ? this.siteEquipment.value().items : [];
    return [
      ...list.map((e) => ({
        id: e.id,
        title: equipmentTitle(e),
        detail: e.location ?? 'Sin ubicación',
      })),
      {
        id: UNKNOWN,
        title: 'Todavía no sé qué equipo es',
        detail: 'El técnico lo identifica en el lugar',
      },
    ];
  });

  /** Otra orden abierta para el mismo equipo (aviso, no bloquea). */
  private readonly openForEquipment = httpResource<Page<WorkOrderSummary>>(() => {
    const id = this.equipmentId();
    return !this.editing() && id && id !== UNKNOWN
      ? {
          url: `${API}/work-orders`,
          params: { equipmentId: id, status: OPEN_STATUSES.join(','), pageSize: 1 },
        }
      : undefined;
  });
  protected readonly openOrder = computed(() => {
    const o = this.openForEquipment.hasValue() ? this.openForEquipment.value().items[0] : undefined;
    return o
      ? { id: o.id, text: `${orderNumber(o.number)}, ${whenText(o, this.today()).toLowerCase()}` }
      : null;
  });

  protected readonly steps = computed(() => {
    const s = this.service();
    return s ? CHECKLIST_PREVIEW[s] : [];
  });

  // ---- Errores -------------------------------------------------------------------
  protected readonly scheduleErrs = computed(() =>
    this.submitted() && !this.editing() ? scheduleErrors(this.schedule(), false) : {},
  );

  protected readonly errors = computed<FieldError[]>(() => {
    if (!this.submitted()) return [];
    const list: FieldError[] = [];
    const server = this.serverFields();
    if (!this.site()) list.push({ id: 'f-sede', text: 'Elegí el cliente y la sede de la visita.' });
    else if (server['customerSiteId'] || server['equipmentId'])
      list.push({ id: 'f-eq', text: 'Revisá la sede y el equipo: puede que ya no existan.' });
    if (!this.service()) list.push({ id: 'f-serv', text: 'Elegí el tipo de servicio.' });
    if (!this.description().trim()) list.push({ id: 'f-desc', text: 'Contá qué hay que hacer.' });
    else if (this.description().length > DESCRIPTION_MAX || server['description'])
      list.push({ id: 'f-desc', text: 'Revisá la descripción: es demasiado larga.' });
    const s = this.scheduleErrs();
    if (s.date) list.push({ id: 'f-fecha', text: s.date });
    if (s.window) list.push({ id: 'f-fecha-a', text: s.window });
    if (s.assignee) list.push({ id: 'f-fecha-tec', text: s.assignee });
    if (!s.date && (server['scheduledDate'] || server['windowStart'] || server['windowEnd']))
      list.push({ id: 'f-fecha', text: 'Revisá la fecha y el horario.' });
    if (!s.assignee && server['assigneeId'])
      list.push({
        id: 'f-fecha-tec',
        text: 'Esa persona ya no puede recibir visitas. Elegí otra.',
      });
    return list;
  });

  protected error(id: string): string | null {
    return this.errors().find((e) => e.id === id)?.text ?? null;
  }

  protected readonly cta = computed(() => {
    if (this.saving()) return 'Guardando…';
    if (this.networkError()) return 'Reintentar';
    if (this.editing()) return 'Guardar cambios';
    const v = this.schedule();
    return v.date && v.assigneeId ? 'Agendar visita' : 'Guardar sin agendar';
  });

  protected readonly visitText = computed(() => {
    if (!this.order.hasValue()) return '';
    const o = this.order.value();
    return o.scheduledDate
      ? `Visita: ${whenText(o, this.today())}${o.assignee ? `, con ${o.assignee.displayName}` : ''}.`
      : 'Esta orden todavía no tiene fecha ni técnico.';
  });

  protected readonly heading = computed(() =>
    this.editing()
      ? `Editar ${this.order.hasValue() ? orderNumber(this.order.value().number) : 'orden'}`
      : 'Nueva orden',
  );

  protected readonly crumbs = computed<Crumb[]>(() => {
    const list: Crumb[] = [{ label: 'Órdenes', link: this.base() }];
    if (this.editing()) {
      const n = this.order.hasValue() ? orderNumber(this.order.value().number) : 'Orden';
      list.push({ label: n, link: this.base(this.orderId()!) }, { label: 'Editar' });
    } else {
      list.push({ label: 'Nueva orden' });
    }
    return list;
  });

  constructor() {
    effect(() => {
      if (!this.order.hasValue()) return;
      const o = this.order.value();
      untracked(() => {
        this.site.set({
          id: o.site.id,
          customerId: o.site.customer.id,
          customerName: o.site.customer.displayName,
          title: siteTitle(o.site),
          address: shortAddress(o.site),
        });
        this.equipmentId.set(o.equipment?.id ?? UNKNOWN);
        this.service.set(o.serviceType);
        this.description.set(o.description);
        this.priority.set(o.priority);
      });
    });
    effect(() => {
      if (!this.fromSite.hasValue()) return;
      const s = this.fromSite.value();
      untracked(() => {
        this.site.set({
          id: s.id,
          customerId: s.customer.id,
          customerName: s.customer.displayName,
          title: siteTitle(s),
          address: shortAddress(s),
        });
        if (this.fromEquipment.hasValue()) this.equipmentId.set(this.fromEquipment.value().id);
      });
    });
    effect(() => {
      // Desde la agenda: «Nueva orden para Diego» ese día.
      const tecnico = this.tecnico();
      const fecha = this.fecha();
      if (this.editing()) return;
      untracked(() =>
        this.schedule.update((v) => ({
          ...v,
          assigneeId: tecnico ?? v.assigneeId,
          date: fecha && DAY.test(fecha) ? fecha : v.date,
        })),
      );
    });
    effect(() => {
      // Cliente con una sola sede: queda elegida.
      if (!this.pickCustomer.hasValue()) return;
      const c = this.pickCustomer.value();
      if (c.sites.length === 1) untracked(() => this.chooseSite(c, c.sites[0]!.id));
    });
  }

  protected base(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', 'ordenes', ...path];
  }

  protected link(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', ...path];
  }

  // ---- Elegir ----------------------------------------------------------------------
  protected onPickText(value: string): void {
    this.pickText.set(value);
    clearTimeout(this.pickTimer);
    this.pickTimer = setTimeout(() => this.pickTerm.set(value.trim()), 250);
  }

  protected selectCustomer(id: string): void {
    this.pickCustomerId.set(id);
  }

  protected otherCustomer(): void {
    this.pickCustomerId.set(null);
  }

  protected chooseSite(customer: Customer, siteId: string): void {
    const s = customer.sites.find((x) => x.id === siteId);
    if (!s) return;
    this.site.set({
      id: s.id,
      customerId: customer.id,
      customerName: customer.displayName,
      title: siteTitle(s),
      address: shortAddress(s),
    });
    this.equipmentId.set('');
    this.serverFields.set({});
  }

  protected changeSite(): void {
    this.changedSite.set(true);
    this.site.set(null);
    this.equipmentId.set('');
    this.pickCustomerId.set(null);
    this.pickText.set('');
    this.pickTerm.set('');
  }

  protected customerIcon = customerIcon;
  protected siteTitle = siteTitle;
  protected shortAddress = shortAddress;

  protected siteLabel(s: PickedSite): string {
    return s.title === s.customerName ? s.customerName : `${s.customerName} · ${s.title}`;
  }

  // ---- Guardar -------------------------------------------------------------------
  async save(event?: Event): Promise<void> {
    event?.preventDefault();
    this.submitted.set(true);
    this.networkError.set(false);
    this.serverMessage.set(null);
    this.serverFields.set({});
    if (this.errors().length > 0) {
      focusErrorSummary();
      return;
    }
    if (this.saving()) return;

    this.saving.set(true);
    const eq = this.equipmentId();
    const equipmentId = eq && eq !== UNKNOWN ? eq : null;
    try {
      if (this.editing()) {
        const o = this.order.value()!;
        await firstValueFrom(
          this.http.patch<WorkOrder>(`${API}/work-orders/${o.id}`, {
            version: o.version,
            equipmentId,
            serviceType: this.service(),
            priority: this.priority(),
            description: this.description().trim(),
          }),
        );
        this.flash.show('Cambios guardados.');
        await this.router.navigate(this.base(o.id));
        return;
      }
      const v = this.schedule();
      const body: CreateWorkOrderInput = {
        customerSiteId: this.site()!.id,
        equipmentId,
        serviceType: this.service() as ServiceType,
        priority: this.priority(),
        description: this.description().trim(),
        scheduledDate: v.date || null,
        windowStart: v.start || null,
        windowEnd: v.end || null,
        assigneeId: v.assigneeId || null,
      };
      const created = await firstValueFrom(this.http.post<WorkOrder>(`${API}/work-orders`, body));
      const who = created.assignee?.displayName.split(' ')[0];
      this.flash.show(
        created.status === 'SCHEDULED'
          ? `Visita agendada. ${who} ya la ve en su celular.`
          : 'Orden guardada sin agendar.',
      );
      await this.router.navigate(this.base(created.id));
    } catch (error) {
      const fields = apiFieldErrors(error);
      const code = apiErrorCode(error);
      if (Object.keys(fields).length) this.serverFields.set(fields);
      else if (code === 'WORK_ORDER_CHANGED')
        this.serverMessage.set(
          'Otra persona cambió esta orden mientras la editabas. Revisá cómo quedó y volvé a hacer tus cambios.',
        );
      else if (code === 'WORK_ORDER_STARTED')
        this.serverMessage.set(
          'La visita ya empezó: el tipo de servicio no se puede cambiar. El resto sí.',
        );
      else if (code === 'WORK_ORDER_CLOSED')
        this.serverMessage.set('Esta orden ya se cerró y no se puede editar.');
      else this.networkError.set(true);
      focusErrorSummary();
    } finally {
      this.saving.set(false);
    }
  }

  protected cancelLink(): string[] {
    return this.editing() ? this.base(this.orderId()!) : this.base();
  }

  protected reloadInitial(): void {
    if (this.order.error()) this.order.reload();
    if (this.fromEquipment.error()) this.fromEquipment.reload();
    if (this.fromSite.error()) this.fromSite.reload();
  }
}
