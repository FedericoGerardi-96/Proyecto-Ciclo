import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Role } from '../../core/api/api';

const PATHS: Record<Role, string> = {
  // Insignia: propietario
  OWNER: 'M12 15a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM8.21 13.89 7 23l5-3 5 3-1.21-9.12',
  // Portapapeles: coordinador
  COORDINATOR:
    'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM9 12h6M9 16h4',
  // Llave: técnico
  TECHNICIAN:
    'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
};

/** Ícono del rol (acompaña siempre a la etiqueta de texto: nunca solo). */
@Component({
  selector: 'ciclo-role-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  template: `<svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2.25"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path [attr.d]="path()" />
  </svg>`,
})
export class RoleIcon {
  readonly role = input.required<Role>();
  protected readonly path = computed(() => PATHS[this.role()]);
}
