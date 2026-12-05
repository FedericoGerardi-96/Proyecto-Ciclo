import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ROLE_LABEL } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { initials } from '../../core/theme/theme.service';
import { Icon } from '../../shared/ui/icon';
import { RoleIcon } from '../../shared/ui/role-icon';

interface Step {
  title: string;
  text: string;
  cta: string;
  path: string;
}

/** Inicio de la empresa (artboards AppDesk / AppMovil): distinto para gestión y para técnicos. */
@Component({
  selector: 'ciclo-home-page',
  imports: [RouterLink, Icon, RoleIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-7' },
})
export class HomePage {
  private readonly session = inject(SessionService);
  protected readonly tenant = inject(TenantContextService).tenant;

  protected readonly firstName = computed(() => this.session.me()?.user.displayName.split(' ')[0] ?? '');
  protected readonly initials = computed(() => initials(this.tenant()?.name ?? ''));
  protected readonly roleLabel = computed(() => ROLE_LABEL[this.tenant()?.role ?? 'TECHNICIAN']);
  protected readonly today = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
    .format(new Date())
    .replace(/^./, (c) => c.toUpperCase());

  protected readonly welcome = computed(() => {
    const t = this.tenant();
    if (!t) return '';
    return t.role === 'OWNER'
      ? `Este es el espacio de ${t.name} en Ciclo. Para arrancar, dejá lista la marca y revisá quiénes forman parte del equipo.`
      : `Tenés el rol de Coordinador en ${t.name}. La marca y los datos de la empresa los maneja el propietario.`;
  });

  protected readonly steps = computed<Step[]>(() => {
    const members: Step = {
      title: 'Revisá los miembros',
      text: 'Confirmá quiénes forman parte del equipo y con qué rol.',
      cta: 'Ver miembros',
      path: 'miembros',
    };
    if (this.tenant()?.role !== 'OWNER') return [members];
    return [
      {
        title: 'Configurá la marca',
        text: 'Revisá el color, el nombre y los datos de contacto que ve tu equipo.',
        cta: 'Ir a Configuración',
        path: 'configuracion',
      },
      members,
    ];
  });
}
