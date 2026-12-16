import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { API } from '../../core/api/api';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { Icon } from '../../shared/ui/icon';
import { type Page, plural, telHref } from '../business/business';
import { LoadError } from '../business/states';
import { OrderTags, tenantToday } from '../work-orders/order-ui';
import {
  capitalize,
  dayLong,
  daysBetween,
  orderEquipment,
  relativeDay,
  serviceLabel,
  whenText,
  windowText,
} from '../work-orders/work-orders';
import { VisitCard } from './visit-card';
import {
  addressShort,
  byDay,
  completedOn,
  contactName,
  groupVisits,
  isVisitTab,
  mapsHref,
  type VisitList,
  type VisitSummary,
  type VisitTab,
  visitsBase,
} from './visits';

const HISTORY_PAGE = 20;
const HISTORY_MAX = 100;

/**
 * «Mis visitas» (diseño Visitas, vista «visitas»): Hoy, Próximas e Historial
 * de quien está logueado. Para el técnico es su inicio; la oficina la ve en
 * `/visitas`, porque en empresas chicas el dueño también sale a la calle.
 */
@Component({
  selector: 'ciclo-my-visits-page',
  imports: [RouterLink, Icon, LoadError, OrderTags, VisitCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './my-visits.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-7 max-w-[760px]' },
})
export class MyVisitsPage {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly context = inject(TenantContextService);
  protected readonly links = visitsBase();
  private readonly tenantDay = tenantToday();

  /**
   * `?vista=proximas|historial`; sin nada, Hoy. Se lee de la ruta (no con un
   * input) porque el inicio del técnico también dibuja esta pantalla.
   */
  private readonly query = toSignal(this.route.queryParamMap);
  protected readonly tab = computed<VisitTab>(() => {
    const v = this.query()?.get('vista');
    return isVisitTab(v) ? v : 'hoy';
  });

  protected readonly list = httpResource<VisitList>(() => `${API}/my-visits`);
  private readonly historySize = signal(HISTORY_PAGE);
  protected readonly history = httpResource<Page<VisitSummary>>(() => ({
    url: `${API}/my-visits/history`,
    params: { pageSize: this.historySize() },
  }));

  /** La última página que llegó: «Ver más» no vacía la lista mientras carga. */
  protected readonly historyPage = linkedSignal<
    Page<VisitSummary> | undefined,
    Page<VisitSummary> | undefined
  >({
    source: () => (this.history.hasValue() ? this.history.value() : undefined),
    computation: (page, previous) => page ?? previous?.value,
  });
  protected readonly today = computed(() =>
    this.list.hasValue() ? this.list.value().today : this.tenantDay(),
  );
  protected readonly todayText = computed(() => capitalize(dayLong(this.today())));

  protected readonly state = computed(() => {
    if (this.tab() === 'historial') {
      if (this.historyPage()) return 'ready';
      return this.history.error() ? 'error' : 'loading';
    }
    if (this.list.hasValue()) return 'ready';
    return this.list.error() ? 'error' : 'loading';
  });

  private readonly groups = computed(() =>
    this.list.hasValue() ? groupVisits(this.list.value().items, this.today()) : null,
  );
  private readonly closed = computed(() => this.historyPage()?.items ?? []);
  private readonly doneToday = computed(() =>
    this.closed().filter((v) => completedOn(v, this.today(), this.context.tenant()?.timezone)),
  );

  protected readonly tabs = computed(() => {
    const g = this.groups();
    const count = g ? g.inProgress.length + g.scheduled.length : 0;
    return [
      { id: 'hoy' as const, label: count ? `Hoy (${count})` : 'Hoy' },
      { id: 'proximas' as const, label: 'Próximas' },
      { id: 'historial' as const, label: 'Historial' },
    ];
  });

  /** Lo que se dibuja en Hoy. */
  protected readonly todayView = computed(() => {
    const g = this.groups();
    if (!g) return null;
    const next = g.scheduled[0] ?? null;
    const sections = [
      { title: 'Más tarde', note: '', items: g.scheduled.slice(1) },
      { title: 'Frenadas hoy', note: '', items: g.stopped },
      {
        title: 'Pendientes de días anteriores',
        note: 'Quedaron sin terminar. Si ya se pueden hacer, abrilas para seguir.',
        items: g.pending,
      },
      { title: 'Terminadas hoy', note: '', items: this.doneToday() },
    ].filter((s) => s.items.length);
    const nothing = !g.inProgress.length && !next;
    const done = this.doneToday().length;
    const following = g.upcoming[0] ?? null;
    let empty: { title: string; text: string; icon: 'check' | 'calendar' } | null = null;
    if (nothing) {
      if (g.stopped.length)
        empty = {
          title: 'No te quedan visitas para hoy',
          text: 'La que frenaste queda en manos de la oficina.',
          icon: 'calendar',
        };
      else if (done)
        empty = {
          title: 'Terminaste las visitas de hoy',
          text: `Hiciste ${plural(done, 'visita', 'visitas')}. Todo quedó guardado.`,
          icon: 'check',
        };
      else
        empty = {
          title: 'No tenés visitas para hoy',
          text: following
            ? `La siguiente es ${relativeDay(following.scheduledDate!, this.today()).toLowerCase()}.`
            : 'Cuando la oficina te asigne una, la vas a ver acá.',
          icon: 'calendar',
        };
    }
    return {
      inProgress: g.inProgress,
      next,
      nextTitle: g.inProgress.length ? 'Próxima visita' : 'Tu próxima visita',
      empty,
      following: nothing ? following : null,
      sections,
    };
  });

  protected readonly upcomingDays = computed(() => {
    const g = this.groups();
    if (!g) return [];
    return byDay(g.upcoming).map((d) => ({
      title:
        daysBetween(this.today(), d.date) === 1
          ? `Mañana, ${dayLong(d.date)}`
          : capitalize(dayLong(d.date)),
      items: d.items,
    }));
  });

  protected readonly moreHistory = computed(() => {
    const h = this.historyPage();
    if (!h) return false;
    return h.total > h.items.length && this.historySize() < HISTORY_MAX;
  });

  protected selectTab(tab: VisitTab): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { vista: tab === 'hoy' ? null : tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Flechas izquierda y derecha entre pestañas (patrón de pestañas de ARIA). */
  protected onTabKey(event: KeyboardEvent): void {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const ids = this.tabs().map((t) => t.id);
    const i = ids.indexOf(this.tab());
    const next = ids[(i + (event.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length]!;
    this.selectTab(next);
    setTimeout(() => document.getElementById(`tab-${next}`)?.focus());
  }

  protected showMore(): void {
    this.historySize.update((n) => Math.min(n + HISTORY_PAGE, HISTORY_MAX));
  }

  protected reload(): void {
    this.list.reload();
    this.history.reload();
  }

  protected readonly window = (v: VisitSummary) => windowText(v.windowStart, v.windowEnd);
  /** Hoy alcanza con el horario; otro día (una visita en curso que viene de antes), también la fecha. */
  protected readonly when = (v: VisitSummary) =>
    v.scheduledDate === this.today() ? this.window(v) : whenText(v, this.today());
  protected readonly address = (v: VisitSummary) => addressShort(v.site);
  protected readonly service = (v: VisitSummary) => serviceLabel(v.serviceType);
  protected readonly equipment = (v: VisitSummary) => orderEquipment(v.equipment);
  protected readonly maps = (v: VisitSummary) => mapsHref(v.site);
  protected readonly contact = (v: VisitSummary) => contactName(v.site);
  protected readonly tel = (phone: string) => telHref(phone);
}
