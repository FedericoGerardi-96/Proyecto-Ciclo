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
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { API } from '../../../core/api/api';
import { TenantContextService } from '../../../core/tenant/tenant-context.service';
import { Icon } from '../../../shared/ui/icon';
import { FlashService } from '../../shell/flash.service';
import { type Customer, isNotFound, type Site, type SiteDetail, siteTitle } from '../business';
import { type Crumb, Crumbs } from '../crumbs';
import { ErrorSummary, type FieldError, focusErrorSummary } from '../error-summary';
import { blank, markServerErrors, siteGroup, siteInput } from '../form-utils';
import { LoadError, Loading, NotFound } from '../states';
import { SiteFields } from './site-fields';

/**
 * Nueva sede / editar sede (diseño Gestión, vistas «sedeNueva» y «sedeEditar»).
 * Calle y número y localidad son obligatorias.
 */
@Component({
  selector: 'ciclo-site-form-page',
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
  templateUrl: './site-form.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-6' },
})
export class SiteFormPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly flash = inject(FlashService);
  private readonly context = inject(TenantContextService);

  readonly customerId = input.required<string>();
  /** Solo en la edición (`…/sedes/:siteId/editar`). */
  readonly siteId = input<string>();
  protected readonly editing = computed(() => !!this.siteId());

  protected readonly form = siteGroup(inject(NonNullableFormBuilder));
  private readonly changes = toSignal(this.form.events.pipe(map(() => ({}))), { initialValue: {} });
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly networkError = signal(false);

  /** Alta: el cliente (para el título y para sugerir la localidad de otra sede). */
  protected readonly customer = httpResource<Customer>(() =>
    this.editing() ? undefined : `${API}/customers/${this.customerId()}`,
  );
  /** Edición: la sede actual. */
  protected readonly site = httpResource<SiteDetail>(() =>
    this.editing() ? `${API}/sites/${this.siteId()}` : undefined,
  );

  protected readonly loadState = computed(() => {
    const error = this.editing() ? this.site.error() : this.customer.error();
    if (error) return isNotFound(error) ? 'not-found' : 'error';
    return (this.editing() ? this.site.hasValue() : this.customer.hasValue()) ? 'ready' : 'loading';
  });

  protected readonly customerName = computed(() => {
    if (this.editing()) return this.site.hasValue() ? this.site.value().customer.displayName : '';
    return this.customer.hasValue() ? this.customer.value().displayName : '';
  });
  protected readonly siteName = computed(() =>
    this.site.hasValue() ? siteTitle(this.site.value()) : 'Sede',
  );

  protected readonly errors = computed<FieldError[]>(() => {
    this.changes();
    if (!this.submitted()) return [];
    const c = this.form.controls;
    const list: FieldError[] = [];
    if (c.streetAddress.invalid || blank(c.streetAddress))
      list.push({ id: 'f-sStreet', text: 'Ingresá la calle y el número.' });
    if (c.locality.invalid || blank(c.locality))
      list.push({ id: 'f-sLocality', text: 'Ingresá la localidad.' });
    for (const [name, label] of [
      ['name', 'el nombre de la sede'],
      ['addressDetails', 'el piso o depto'],
      ['province', 'la provincia'],
      ['postalCode', 'el código postal'],
      ['accessNotes', 'las indicaciones de acceso'],
    ] as const) {
      if (c[name].invalid)
        list.push({ id: FIELD_IDS[name], text: `Revisá ${label}: es demasiado largo.` });
    }
    return list;
  });

  protected readonly crumbs = computed<Crumb[]>(() => {
    const customer = {
      label: this.customerName() || 'Cliente',
      link: this.base('clientes', this.customerId()),
    };
    return this.editing()
      ? [
          { label: 'Clientes', link: this.base('clientes') },
          customer,
          {
            label: this.siteName(),
            link: this.base('clientes', this.customerId(), 'sedes', this.siteId()!),
          },
          { label: 'Editar' },
        ]
      : [{ label: 'Clientes', link: this.base('clientes') }, customer, { label: 'Nueva sede' }];
  });

  constructor() {
    effect(() => {
      // Edición: carga los datos de la sede.
      if (this.site.hasValue()) {
        const s = this.site.value();
        untracked(() =>
          this.form.reset({
            name: s.name ?? '',
            streetAddress: s.streetAddress,
            addressDetails: s.addressDetails ?? '',
            locality: s.locality,
            province: s.province ?? '',
            postalCode: s.postalCode ?? '',
            accessNotes: s.accessNotes ?? '',
          }),
        );
      }
    });
    effect(() => {
      // Alta: sugiere la localidad y la provincia de otra sede del mismo cliente.
      if (!this.customer.hasValue()) return;
      const other: Site | undefined = this.customer.value().sites[0];
      if (other)
        untracked(() =>
          this.form.patchValue({ locality: other.locality, province: other.province ?? '' }),
        );
    });
  }

  protected base(...path: string[]): string[] {
    return ['/', this.context.slug() ?? '', ...path];
  }

  protected cancelLink(): string[] {
    return this.editing()
      ? this.base('clientes', this.customerId(), 'sedes', this.siteId()!)
      : this.base('clientes', this.customerId());
  }

  async save(): Promise<void> {
    this.submitted.set(true);
    this.networkError.set(false);
    if (this.errors().length > 0) {
      focusErrorSummary();
      return;
    }
    if (this.saving()) return;

    this.saving.set(true);
    try {
      const body = siteInput(this.form);
      const id = this.siteId();
      const saved = id
        ? await firstValueFrom(this.http.patch<SiteDetail>(`${API}/sites/${id}`, body))
        : await firstValueFrom(
            this.http.post<Site>(`${API}/customers/${this.customerId()}/sites`, body),
          );
      this.flash.show(id ? 'Cambios guardados.' : 'Sede agregada.');
      await this.router.navigate(this.base('clientes', this.customerId(), 'sedes', saved.id));
    } catch (error) {
      if (!markServerErrors(this.form, error)) this.networkError.set(true);
      focusErrorSummary();
    } finally {
      this.saving.set(false);
    }
  }
}

const FIELD_IDS = {
  name: 'f-sName',
  addressDetails: 'f-sDetails',
  province: 'f-sProvince',
  postalCode: 'f-sPostal',
  accessNotes: 'f-sAccess',
} as const;
