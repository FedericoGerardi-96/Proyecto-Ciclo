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
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { API } from '../../../core/api/api';
import { TenantContextService } from '../../../core/tenant/tenant-context.service';
import { Icon } from '../../../shared/ui/icon';
import { FlashService } from '../../shell/flash.service';
import {
  CAPACITY_UNITS,
  type CapacityUnit,
  capacityInput,
  type Customer,
  type CustomerSummary,
  customerIcon,
  type Equipment,
  type EquipmentInput,
  equipmentTitle,
  EQUIPMENT_TYPES,
  type EquipmentType,
  isNotFound,
  optional,
  type Page,
  shortAddress,
  type SiteDetail,
  siteTitle,
} from '../business';
import { type Crumb, Crumbs } from '../crumbs';
import { ErrorSummary, type FieldError, focusErrorSummary } from '../error-summary';
import { markServerErrors } from '../form-utils';
import { LoadError, Loading, NotFound } from '../states';

/** Sede elegida, con lo necesario para mostrarla. */
interface PickedSite {
  id: string;
  customerId: string;
  customerName: string;
  title: string;
  address: string;
}

const CAPACITY_PATTERN = /^\d+([.,]\d{1,2})?$/;
const LOCATION_SUGGESTIONS = ['Living', 'Dormitorio', 'Cocina', 'Oficina', 'Terraza'];

/**
 * Nuevo equipo / editar equipo (diseño Gestión, vistas «equipoNuevo» y
 * «equipoEditar»). Solo la sede y el tipo son obligatorios, para no frenar la
 * carga de un equipo viejo sin placa.
 */
@Component({
  selector: 'ciclo-equipment-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Icon,
    Crumbs,
    ErrorSummary,
    Loading,
    LoadError,
    NotFound,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './equipment-form.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-6' },
})
export class EquipmentFormPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly flash = inject(FlashService);
  private readonly context = inject(TenantContextService);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Edición (`equipos/:equipmentId/editar`). */
  readonly equipmentId = input<string>();
  /** Alta desde una sede (`equipos/nuevo?sede=…`): la sede viene elegida. */
  readonly sede = input<string>();
  protected readonly editing = computed(() => !!this.equipmentId());

  protected readonly types = EQUIPMENT_TYPES;
  protected readonly units = CAPACITY_UNITS;
  protected readonly locationSuggestions = LOCATION_SUGGESTIONS;

  protected readonly form = this.fb.group({
    type: this.fb.control<EquipmentType | ''>('', Validators.required),
    brand: ['', [Validators.maxLength(60)]],
    model: ['', [Validators.maxLength(80)]],
    serialNumber: ['', [Validators.maxLength(80)]],
    capacityValue: [''],
    capacityUnit: this.fb.control<CapacityUnit | ''>(''),
    location: ['', [Validators.maxLength(120)]],
    notes: ['', [Validators.maxLength(2000)]],
  });
  private readonly changes = toSignal(this.form.events.pipe(map(() => ({}))), { initialValue: {} });

  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly networkError = signal(false);

  // ---- Sede -------------------------------------------------------------
  protected readonly site = signal<PickedSite | null>(null);
  /** Sede original (edición), para «Dejarlo en …». */
  protected readonly originalSite = signal<PickedSite | null>(null);
  /** Eligiendo otra sede (alta sin sede o «Mover a otra sede»). */
  protected readonly picking = signal(false);
  protected readonly pickText = signal('');
  private readonly pickTerm = signal('');
  private pickTimer: ReturnType<typeof setTimeout> | undefined;
  protected readonly pickCustomerId = signal<string | null>(null);
  /** El cliente se eligió en la búsqueda (si tiene una sola sede, queda elegida). */
  private readonly autoChoose = signal(false);

  protected readonly customers = httpResource<Page<CustomerSummary>>(() =>
    this.picking() && !this.pickCustomerId()
      ? {
          url: `${API}/customers`,
          params: { pageSize: 6, ...(this.pickTerm() ? { search: this.pickTerm() } : {}) },
        }
      : undefined,
  );
  protected readonly pickCustomer = httpResource<Customer>(() =>
    this.pickCustomerId() ? `${API}/customers/${this.pickCustomerId()}` : undefined,
  );

  // ---- Datos iniciales ----------------------------------------------------
  protected readonly equipment = httpResource<Equipment>(() =>
    this.equipmentId() ? `${API}/equipment/${this.equipmentId()}` : undefined,
  );
  protected readonly initialSite = httpResource<SiteDetail>(() =>
    !this.editing() && this.sede() ? `${API}/sites/${this.sede()}` : undefined,
  );

  protected readonly loadState = computed(() => {
    if (this.editing()) {
      if (this.equipment.error()) return isNotFound(this.equipment.error()) ? 'not-found' : 'error';
      return this.equipment.hasValue() ? 'ready' : 'loading';
    }
    if (this.sede()) {
      // Una sede inexistente en el link no frena el alta: se elige otra.
      if (this.initialSite.error()) return isNotFound(this.initialSite.error()) ? 'ready' : 'error';
      return this.initialSite.hasValue() ? 'ready' : 'loading';
    }
    return 'ready';
  });

  protected readonly capacityFilled = computed(() => {
    this.changes();
    const v = this.form.getRawValue();
    return v.capacityValue.trim() !== '' || v.capacityUnit !== '';
  });

  protected readonly selectedType = computed(() => {
    this.changes();
    return this.form.controls.type.value;
  });

  protected readonly errors = computed<FieldError[]>(() => {
    this.changes();
    if (!this.submitted()) return [];
    const list: FieldError[] = [];
    if (!this.site() || this.picking())
      list.push({ id: 'f-site', text: 'Elegí el cliente y la sede donde está el equipo.' });
    if (this.form.controls.type.invalid)
      list.push({ id: 'f-type', text: 'Elegí el tipo de equipo.' });
    const capacity = this.capacityError();
    if (capacity) list.push({ id: 'f-capacityValue', text: capacity });
    for (const [name, label, id] of [
      ['brand', 'la marca', 'f-brand'],
      ['model', 'el modelo', 'f-model'],
      ['serialNumber', 'el número de serie', 'f-serial'],
      ['location', 'la ubicación', 'f-location'],
      ['notes', 'las observaciones', 'f-notes'],
    ] as const) {
      if (this.form.controls[name].invalid)
        list.push({ id, text: `Revisá ${label}: es demasiado largo.` });
    }
    return list;
  });

  protected error(id: string): string | null {
    return this.errors().find((e) => e.id === id)?.text ?? null;
  }

  protected readonly crumbs = computed<Crumb[]>(() => {
    if (this.editing()) {
      const title = this.equipment.hasValue() ? equipmentTitle(this.equipment.value()) : 'Equipo';
      return [
        { label: 'Equipos', link: this.base('equipos') },
        { label: title, link: this.base('equipos', this.equipmentId()!) },
        { label: 'Editar' },
      ];
    }
    const from = this.initialSite.hasValue() ? this.initialSite.value() : null;
    return from
      ? [
          { label: 'Clientes', link: this.base('clientes') },
          { label: from.customer.displayName, link: this.base('clientes', from.customer.id) },
          {
            label: siteTitle(from),
            link: this.base('clientes', from.customer.id, 'sedes', from.id),
          },
          { label: 'Nuevo equipo' },
        ]
      : [{ label: 'Equipos', link: this.base('equipos') }, { label: 'Nuevo equipo' }];
  });

  constructor() {
    effect(() => {
      if (!this.initialSite.hasValue()) return;
      const s = this.initialSite.value();
      untracked(() =>
        this.site.set({
          id: s.id,
          customerId: s.customer.id,
          customerName: s.customer.displayName,
          title: siteTitle(s),
          address: shortAddress(s),
        }),
      );
    });
    effect(() => {
      // Alta sin sede (o con un link a una sede que no existe): a elegir.
      if (!this.editing() && this.loadState() === 'ready' && !this.site())
        untracked(() => this.picking.set(true));
    });
    effect(() => {
      if (!this.equipment.hasValue()) return;
      const e = this.equipment.value();
      untracked(() => {
        const site: PickedSite = {
          id: e.site.id,
          customerId: e.site.customer.id,
          customerName: e.site.customer.displayName,
          title: siteTitle(e.site),
          address: shortAddress(e.site),
        };
        this.site.set(site);
        this.originalSite.set(site);
        this.form.reset({
          type: e.type,
          brand: e.brand ?? '',
          model: e.model ?? '',
          serialNumber: e.serialNumber ?? '',
          capacityValue: e.capacity ? capacityInput(e.capacity.value) : '',
          capacityUnit: e.capacity?.unit ?? '',
          location: e.location ?? '',
          notes: e.notes ?? '',
        });
      });
    });
    effect(() => {
      // Cliente con una sola sede, elegido en la búsqueda: la sede queda elegida.
      if (!this.pickCustomer.hasValue() || !this.autoChoose()) return;
      const c = this.pickCustomer.value();
      if (c.sites.length === 1) untracked(() => this.chooseSite(c, c.sites[0]!.id));
    });
  }

  protected base(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', ...path];
  }

  // ---- Capacidad ----------------------------------------------------------
  protected capacityError(): string | null {
    const v = this.form.controls.capacityValue.value.trim();
    const unit = this.form.controls.capacityUnit.value;
    if (v && !unit) return 'Elegí la unidad: la capacidad va con valor y unidad.';
    if (!v && unit) return 'Ingresá el valor de la capacidad o tocá «Borrar capacidad».';
    if (v && !CAPACITY_PATTERN.test(v))
      return 'Usá un número con hasta 2 decimales, por ejemplo 2250 o 5,3.';
    if (v && Number(v.replace(',', '.')) <= 0) return 'La capacidad tiene que ser mayor a 0.';
    if (v && Number(v.replace(',', '.')) > 99_999_999.99)
      return 'Revisá la capacidad: el valor es demasiado grande.';
    if (this.form.controls.capacityValue.hasError('server')) return 'Revisá la capacidad.';
    return null;
  }

  protected clearCapacity(): void {
    this.form.patchValue({ capacityValue: '', capacityUnit: '' });
  }

  protected isLocation(s: string): boolean {
    this.changes();
    return this.form.controls.location.value.trim().toLowerCase() === s.toLowerCase();
  }

  // ---- Elegir sede ----------------------------------------------------------
  protected startPicking(): void {
    const current = this.site();
    this.picking.set(true);
    this.pickText.set('');
    this.pickTerm.set('');
    // Arranca por las sedes del mismo cliente; «Cambiar cliente» vuelve a la búsqueda.
    this.autoChoose.set(false);
    this.pickCustomerId.set(current?.customerId ?? null);
  }

  protected onPickText(value: string): void {
    this.pickText.set(value);
    clearTimeout(this.pickTimer);
    this.pickTimer = setTimeout(() => this.pickTerm.set(value.trim()), 250);
  }

  protected selectCustomer(id: string): void {
    this.autoChoose.set(!this.editing());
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
    this.picking.set(false);
  }

  protected keepOriginal(): void {
    this.site.set(this.originalSite());
    this.picking.set(false);
  }

  protected readonly pickResults = computed(() =>
    this.customers.hasValue()
      ? this.customers.value().items.map((c) => ({
          id: c.id,
          name: c.displayName,
          icon: customerIcon(c.type),
          detail: c.localities.join(' · ') || 'Sin sedes',
          hasSites: c.siteCount > 0,
        }))
      : [],
  );

  protected customerIcon = customerIcon;
  protected siteTitle = siteTitle;
  protected shortAddress = shortAddress;

  // ---- Guardar --------------------------------------------------------------
  private body(): EquipmentInput {
    const v = this.form.getRawValue();
    const value = v.capacityValue.trim();
    return {
      customerSiteId: this.site()!.id,
      type: v.type as EquipmentType,
      brand: optional(v.brand),
      model: optional(v.model),
      serialNumber: optional(v.serialNumber),
      capacity: value
        ? { value: Number(value.replace(',', '.')), unit: v.capacityUnit as CapacityUnit }
        : null,
      location: optional(v.location),
      notes: optional(v.notes),
    };
  }

  async save(another = false): Promise<void> {
    this.submitted.set(true);
    this.networkError.set(false);
    if (this.errors().length > 0) {
      focusErrorSummary();
      return;
    }
    if (this.saving()) return;

    this.saving.set(true);
    const site = this.site()!;
    try {
      const id = this.equipmentId();
      const body = this.body();
      const saved = id
        ? await firstValueFrom(this.http.patch<Equipment>(`${API}/equipment/${id}`, body))
        : await firstValueFrom(this.http.post<Equipment>(`${API}/equipment`, body));

      if (id) {
        const moved = site.id !== this.originalSite()?.id;
        this.flash.show(moved ? 'Equipo movido a la otra sede.' : 'Cambios guardados.');
        await this.router.navigate(this.base('equipos', saved.id));
      } else if (another) {
        // Queda en la misma sede, con el formulario vacío.
        this.form.reset();
        this.submitted.set(false);
        this.flash.showNow('Equipo agregado. Ya podés cargar el siguiente en la misma sede.');
        window.scrollTo({ top: 0 });
        document.getElementById('f-type')?.querySelector<HTMLInputElement>('input')?.focus();
      } else {
        this.flash.show('Equipo agregado a la sede.');
        await this.router.navigate(this.base('clientes', site.customerId, 'sedes', site.id));
      }
    } catch (error) {
      const rename = {
        capacity: 'capacityValue',
        'capacity.value': 'capacityValue',
        'capacity.unit': 'capacityUnit',
      };
      if (!markServerErrors(this.form, error, rename)) this.networkError.set(true);
      focusErrorSummary();
    } finally {
      this.saving.set(false);
    }
  }

  protected cancelLink(): string[] {
    if (this.editing()) return this.base('equipos', this.equipmentId()!);
    const from = this.initialSite.hasValue() ? this.initialSite.value() : null;
    return from ? this.base('clientes', from.customer.id, 'sedes', from.id) : this.base('equipos');
  }
}
