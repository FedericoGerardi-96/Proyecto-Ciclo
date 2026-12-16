import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API, apiErrorCode } from '../../core/api/api';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { Icon } from '../../shared/ui/icon';
import {
  addressLine1,
  addressLine2,
  equipmentTitle,
  formatCapacity,
  isNotFound,
  telHref,
} from '../business/business';
import { Loading, LoadError } from '../business/states';
import { OrderTags, StatusBadge, tenantToday } from '../work-orders/order-ui';
import {
  momentText,
  orderNumber,
  relativeDay,
  serviceLabel,
  whenText,
} from '../work-orders/work-orders';
import { contactName, mapsHref, materialsText, type Visit, visitsBase } from './visits';

/**
 * Ficha de una visita (diseño Visitas, vista «visita»): cómo llegar, qué hay
 * que hacer, el equipo y sus últimas intervenciones. Abajo, la acción que
 * corresponde: empezar, retomar o seguir con el trabajo.
 */
@Component({
  selector: 'ciclo-visit-page',
  imports: [RouterLink, Icon, Loading, LoadError, OrderTags, StatusBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './visit.page.html',
  host: { class: 'flex flex-col gap-5 max-w-[760px] pb-36 lg:pb-28' },
})
export class VisitPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly context = inject(TenantContextService);
  protected readonly links = visitsBase();
  private readonly tenantDay = tenantToday();

  readonly visitId = input.required<string>();

  protected readonly visit = httpResource<Visit>(() => `${API}/my-visits/${this.visitId()}`);
  private readonly current = computed(() =>
    this.visit.hasValue() ? this.visit.value() : undefined,
  );

  protected readonly state = computed(() => {
    if (this.visit.error()) return isNotFound(this.visit.error()) ? 'not-found' : 'error';
    return this.visit.hasValue() ? 'ready' : 'loading';
  });

  protected readonly busy = signal(false);
  protected readonly actionError = signal<string | null>(null);

  protected readonly view = computed(() => {
    const v = this.current();
    if (!v) return null;
    const today = this.tenantDay();
    const tz = this.context.tenant()?.timezone;
    const since = v.statusChangedAt ? momentText(v.statusChangedAt, tz, today) : null;
    const notices: Partial<Record<Visit['status'], { title: string; tone: string }>> = {
      ON_HOLD: {
        title: since ? `En pausa desde ${since}` : 'En pausa',
        tone: 'border-warning-line bg-warning-bg text-warning',
      },
      WAITING_APPROVAL: {
        title: 'La oficina está esperando la respuesta del cliente',
        tone: 'border-warning bg-surface text-warning',
      },
      CANCELLED: {
        title: 'Cancelada · no hay que ir',
        tone: 'border-line-strong bg-surface-muted text-ink-soft',
      },
    };
    const e = v.equipment;
    return {
      number: orderNumber(v.number),
      when: whenText(v, today),
      service: serviceLabel(v.serviceType),
      address1: addressLine1(v.site),
      address2: addressLine2(v.site),
      maps: mapsHref(v.site),
      contact: contactName(v.site),
      phone: v.site.customer.contactPhone,
      notice: notices[v.status] ? { ...notices[v.status]!, text: v.statusReason } : null,
      equipment: e ? equipmentTitle(e) : 'Equipo por identificar',
      equipmentSub: e
        ? e.location
        : 'La oficina todavía no sabe cuál es. Mirá en el lugar y elegilo al finalizar.',
      data: e
        ? [
            { k: 'Capacidad', v: formatCapacity(e.capacity) },
            { k: 'Número de serie', v: e.serialNumber },
          ]
        : [],
      history: v.equipmentHistory.map((h) => ({
        id: h.id,
        line: [
          h.scheduledDate ? relativeDay(h.scheduledDate, today) : null,
          serviceLabel(h.serviceType),
          h.assignee?.displayName,
        ]
          .filter(Boolean)
          .join(' · '),
        text: h.resultSummary,
      })),
      materials: v.materials.length ? materialsText(v.materials) : null,
    };
  });

  /** La barra de abajo: empezar, retomar o seguir. */
  protected readonly action = computed(() => {
    const v = this.current();
    if (!v) return null;
    const can = v.allowedTransitions.some((t) => t.to === 'IN_PROGRESS');
    if (v.status === 'IN_PROGRESS')
      return { label: 'Seguir con la visita', help: 'La visita está en curso.', start: false };
    if (v.status === 'SCHEDULED' && can)
      return {
        label: 'Empezar visita',
        help: 'Tocalo al llegar. Si no hay nadie o no podés entrar, la pausás con el motivo.',
        start: true,
      };
    if (v.status === 'ON_HOLD' && can)
      return {
        label: 'Retomar visita',
        help: 'Tocalo cuando estés en el lugar y puedas seguir.',
        start: true,
      };
    return null;
  });

  protected tel(phone: string): string {
    return telHref(phone);
  }

  protected async go(): Promise<void> {
    const v = this.current();
    const a = this.action();
    if (!v || !a || this.busy()) return;
    if (!a.start) {
      await this.router.navigate(this.links.visit(v.id, 'trabajo'));
      return;
    }
    this.busy.set(true);
    this.actionError.set(null);
    try {
      await firstValueFrom(
        this.http.post<Visit>(`${API}/my-visits/${v.id}/transitions`, {
          version: v.version,
          to: 'IN_PROGRESS',
        }),
      );
      await this.router.navigate(this.links.visit(v.id, 'trabajo'));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 0) {
        this.actionError.set('No se pudo empezar: no hay conexión. Buscá señal y volvé a tocar.');
      } else {
        // Otra persona la cambió (o ya no es tuya): se muestra cómo quedó.
        this.actionError.set(
          apiErrorCode(error) === 'WORK_ORDER_NOT_FOUND'
            ? null
            : 'La oficina cambió esta visita recién. Ya ves cómo quedó.',
        );
        this.visit.reload();
      }
    } finally {
      this.busy.set(false);
    }
  }
}
