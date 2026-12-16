import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { MyVisitsPage } from '../visits/my-visits.page';
import { ManagerHome } from '../work-orders/manager-home';

/**
 * Inicio de la empresa: para la oficina, las órdenes del día y lo que necesita
 * atención; para el técnico, sus visitas (Hito 3).
 */
@Component({
  selector: 'ciclo-home-page',
  imports: [ManagerHome, MyVisitsPage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-7' },
})
export class HomePage {
  protected readonly tenant = inject(TenantContextService).tenant;
}
