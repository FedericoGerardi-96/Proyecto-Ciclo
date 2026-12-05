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
  type Customer,
  CUSTOMER_TYPES,
  type CustomerInput,
  type CustomerType,
  isNotFound,
  optional,
} from '../business';
import { type Crumb, Crumbs } from '../crumbs';
import { ErrorSummary, type FieldError, focusErrorSummary } from '../error-summary';
import {
  blank,
  EMAIL_PATTERN,
  markServerErrors,
  PHONE_PATTERN,
  siteGroup,
  siteInput,
  siteTouched,
} from '../form-utils';
import { SiteFields } from '../sites/site-fields';
import { LoadError, Loading, NotFound } from '../states';

/**
 * Nuevo cliente / editar cliente (diseño Gestión, vistas «clienteNuevo» y
 * «clienteEditar»). En el alta se puede cargar la primera sede en el mismo paso.
 */
@Component({
  selector: 'ciclo-customer-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Icon,
    Crumbs,
    ErrorSummary,
    SiteFields,
    Loading,
    LoadError,
    NotFound,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-form.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-6' },
})
export class CustomerFormPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly flash = inject(FlashService);
  private readonly context = inject(TenantContextService);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Solo en la edición (`clientes/:customerId/editar`). */
  readonly customerId = input<string>();
  protected readonly editing = computed(() => !!this.customerId());

  protected readonly types = CUSTOMER_TYPES;

  protected readonly form = this.fb.group({
    type: this.fb.control<CustomerType | ''>('', Validators.required),
    displayName: ['', [Validators.required, Validators.maxLength(160)]],
    contactName: ['', [Validators.maxLength(120)]],
    contactPhone: ['', [Validators.pattern(PHONE_PATTERN)]],
    contactEmail: ['', [Validators.pattern(EMAIL_PATTERN), Validators.maxLength(254)]],
    notes: ['', [Validators.maxLength(2000)]],
    site: siteGroup(this.fb),
  });
  private readonly changes = toSignal(this.form.events.pipe(map(() => ({}))), { initialValue: {} });

  protected readonly siteOpen = signal(true);
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly networkError = signal(false);

  /** Edición: datos actuales del cliente. */
  protected readonly customer = httpResource<Customer>(() =>
    this.customerId() ? `${API}/customers/${this.customerId()}` : undefined,
  );
  protected readonly loadState = computed(() => {
    if (!this.editing()) return 'ready';
    if (this.customer.error()) return isNotFound(this.customer.error()) ? 'not-found' : 'error';
    return this.customer.hasValue() ? 'ready' : 'loading';
  });

  protected readonly type = computed(() => {
    this.changes();
    return this.form.controls.type.value;
  });
  protected readonly nameLabel = computed(() =>
    this.type() === 'BUSINESS'
      ? 'Nombre del negocio'
      : this.type() === 'PERSON'
        ? 'Nombre y apellido'
        : 'Nombre',
  );
  protected readonly notesCount = computed(() => {
    this.changes();
    return this.form.controls.notes.value.length;
  });

  /** En el alta, la sede se valida solo si está abierta y tiene algo escrito. */
  protected readonly siteActive = computed(() => {
    this.changes();
    return !this.editing() && this.siteOpen() && siteTouched(this.form.controls.site);
  });

  protected readonly errors = computed<FieldError[]>(() => {
    this.changes();
    if (!this.submitted()) return [];
    const c = this.form.controls;
    const list: FieldError[] = [];
    if (c.type.invalid) list.push({ id: 'f-type', text: 'Elegí si es una persona o un negocio.' });
    if (c.displayName.invalid || blank(c.displayName)) {
      list.push({
        id: 'f-name',
        text: blank(c.displayName)
          ? 'Ingresá el nombre del cliente.'
          : 'Revisá el nombre: hasta 160 caracteres.',
      });
    }
    if (c.contactName.invalid)
      list.push({ id: 'f-contact', text: 'Revisá el nombre de contacto: hasta 120 caracteres.' });
    if (c.contactPhone.invalid)
      list.push({
        id: 'f-phone',
        text: 'Revisá el teléfono: solo números, espacios, guiones, paréntesis y +.',
      });
    if (c.contactEmail.invalid)
      list.push({
        id: 'f-email',
        text: 'Revisá el email: tiene que tener la forma nombre@dominio.com.',
      });
    if (c.notes.invalid)
      list.push({ id: 'f-notes', text: 'Las observaciones admiten hasta 2000 caracteres.' });
    if (this.siteActive()) {
      const s = c.site.controls;
      if (s.streetAddress.invalid || blank(s.streetAddress))
        list.push({ id: 'f-sStreet', text: 'Ingresá la calle y el número de la sede.' });
      if (s.locality.invalid || blank(s.locality))
        list.push({ id: 'f-sLocality', text: 'Ingresá la localidad de la sede.' });
    }
    return list;
  });

  protected error(id: string): string | null {
    return this.errors().find((e) => e.id === id)?.text ?? null;
  }

  protected readonly crumbs = computed<Crumb[]>(() => {
    const name = this.customer.hasValue() ? this.customer.value().displayName : 'Cliente';
    return this.editing()
      ? [
          { label: 'Clientes', link: this.base('clientes') },
          { label: name, link: this.base('clientes', this.customerId()!) },
          { label: 'Editar' },
        ]
      : [{ label: 'Clientes', link: this.base('clientes') }, { label: 'Nuevo cliente' }];
  });

  constructor() {
    // «Crear el cliente "juan perez"» desde una búsqueda sin resultados.
    const name: unknown = this.router.currentNavigation()?.extras.state?.['displayName'];
    if (typeof name === 'string') this.form.controls.displayName.setValue(name);

    // Edición: carga los datos una vez.
    effect(() => {
      if (!this.customer.hasValue()) return;
      const c = this.customer.value();
      untracked(() =>
        this.form.patchValue({
          type: c.type,
          displayName: c.displayName,
          contactName: c.contactName ?? '',
          contactPhone: c.contactPhone ?? '',
          contactEmail: c.contactEmail ?? '',
          notes: c.notes ?? '',
        }),
      );
    });
  }

  protected base(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', ...path];
  }

  protected cancelLink(): string[] {
    return this.editing() ? this.base('clientes', this.customerId()!) : this.base('clientes');
  }

  async save(): Promise<void> {
    this.submitted.set(true);
    this.networkError.set(false);
    if (this.errors().length > 0) {
      focusErrorSummary();
      return;
    }
    if (this.saving()) return;

    const v = this.form.getRawValue();
    const body: CustomerInput = {
      type: v.type as CustomerType,
      displayName: v.displayName.trim(),
      // El nombre de contacto solo aplica a negocios.
      contactName: v.type === 'BUSINESS' ? optional(v.contactName) : null,
      contactPhone: optional(v.contactPhone),
      contactEmail: optional(v.contactEmail)?.toLowerCase() ?? null,
      notes: optional(v.notes),
      ...(this.siteActive() ? { site: siteInput(this.form.controls.site) } : {}),
    };

    this.saving.set(true);
    try {
      const id = this.customerId();
      const saved = id
        ? await firstValueFrom(this.http.patch<Customer>(`${API}/customers/${id}`, body))
        : await firstValueFrom(this.http.post<Customer>(`${API}/customers`, body));
      this.flash.show(id ? 'Cambios guardados.' : 'Cliente creado.');
      await this.router.navigate(this.base('clientes', saved.id));
    } catch (error) {
      if (!markServerErrors(this.form, error)) this.networkError.set(true);
      focusErrorSummary();
    } finally {
      this.saving.set(false);
    }
  }
}
