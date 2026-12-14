import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { Icon } from '../../shared/ui/icon';
import { ManagerHome } from '../work-orders/manager-home';

/**
 * Inicio de la empresa: para la oficina, las órdenes del día y lo que necesita
 * atención (Hito 3); para el técnico, sus visitas (pantallas del incremento 5).
 */
@Component({
  selector: 'ciclo-home-page',
  imports: [Icon, ManagerHome],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-7' },
})
export class HomePage {
  protected readonly tenant = inject(TenantContextService).tenant;
  protected readonly today = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
    .format(new Date())
    .replace(/^./, (c) => c.toUpperCase());
}
