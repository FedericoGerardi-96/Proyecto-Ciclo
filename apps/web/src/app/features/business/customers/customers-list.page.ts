import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { API } from '../../../core/api/api';
import { TenantContextService } from '../../../core/tenant/tenant-context.service';
import { Icon } from '../../../shared/ui/icon';
import {
  type CustomerSummary,
  customerIcon,
  customerTypeLabel,
  type Page,
  PAGE_SIZE,
  plural,
} from '../business';
import { listQuery, pageNumber, pageRange } from '../list-query';
import { LoadError, Loading } from '../states';

/** «juan perez» → «Juan Perez», para precargar el alta desde una búsqueda sin resultados. */
function titleCase(text: string): string {
  return text
    .trim()
    .replace(/(^|\s)(\p{L})/gu, (_, space: string, letter: string) => space + letter.toUpperCase());
}

/**
 * Clientes · listado (diseño Gestión, vista «clientes»): buscador destacado,
 * tabla en escritorio y tarjetas en celular, paginado de a 20.
 */
@Component({
  selector: 'ciclo-customers-list-page',
  imports: [RouterLink, Icon, Loading, LoadError],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customers-list.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-6' },
})
export class CustomersListPage {
  private readonly router = inject(Router);
  protected readonly tenant = inject(TenantContextService).tenant;

  /** Query params (`?q=&pagina=`). */
  readonly q = input<string>();
  readonly pagina = input<string>();

  protected readonly search = listQuery(this.q);
  protected readonly page = computed(() => pageNumber(this.pagina()));
  protected readonly term = computed(() => (this.q() ?? '').trim());

  protected readonly customers = httpResource<Page<CustomerSummary>>(() => ({
    url: `${API}/customers`,
    params: {
      page: this.page(),
      pageSize: PAGE_SIZE,
      ...(this.term() ? { search: this.term() } : {}),
    },
  }));

  /** Última página recibida: mientras llega la siguiente se sigue mostrando (sin parpadeo al buscar). */
  private readonly data = linkedSignal<
    Page<CustomerSummary> | undefined,
    Page<CustomerSummary> | undefined
  >({
    source: () => (this.customers.hasValue() ? this.customers.value() : undefined),
    computation: (page, previous) => page ?? previous?.value,
  });

  /** Total sin búsqueda (para el subtítulo); se recuerda mientras se busca. */
  protected readonly allTotal = linkedSignal<number | null, number | null>({
    source: () => (this.customers.hasValue() && !this.term() ? this.customers.value().total : null),
    computation: (total, previous) => total ?? previous?.value ?? null,
  });

  protected readonly state = computed(() => {
    if (this.customers.error()) return 'error';
    const page = this.data();
    if (!page) return 'loading';
    if (page.total === 0) return this.term() ? 'none' : 'empty';
    return 'rows';
  });

  protected readonly rows = computed(() =>
    (this.data()?.items ?? []).map((c) => ({
      ...c,
      typeLabel: customerTypeLabel(c.type),
      icon: customerIcon(c.type),
      contact:
        c.contactName ?? (c.type === 'PERSON' ? 'Contacto directo' : 'Sin nombre de contacto'),
      phone: c.contactPhone ?? 'Sin teléfono',
      contactLine:
        [c.contactName, c.contactPhone].filter(Boolean).join(' · ') || 'Sin datos de contacto',
      sitesText: plural(c.siteCount, 'sede', 'sedes'),
      localities: c.localities.join(', ') || 'Sin domicilio',
    })),
  );

  protected readonly paging = computed(() => {
    const data = this.data();
    if (!data) return null;
    const { page, pageSize, total, items } = data;
    return {
      range: pageRange(page, pageSize, items.length, total),
      total,
      prev: page > 1 ? String(page - 1) : null,
      next: page * pageSize < total ? String(page + 1) : null,
    };
  });

  protected readonly countText = computed(() => {
    const total = this.paging()?.total ?? 0;
    return this.term()
      ? `${plural(total, 'resultado', 'resultados')} para «${this.term()}»`
      : 'Ordenados por nombre';
  });

  protected link(path: string): string[] {
    return ['/', this.tenant()?.slug ?? '', 'clientes', path];
  }

  protected createWithName(): void {
    void this.router.navigate(this.link('nuevo'), {
      state: { displayName: titleCase(this.term()) },
    });
  }
}
