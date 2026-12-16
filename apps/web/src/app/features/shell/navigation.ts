import type { Role } from '../../core/api/api';
import type { IconName } from '../../shared/ui/icon';

/** Roles que pueden entrar a una sección (`data.roles` de la ruta). Sin `roles`: todos. */
export const ROUTE_ROLES = 'roles';

export const MANAGERS: Role[] = ['OWNER', 'COORDINATOR'];

export interface NavItem {
  label: string;
  icon: IconName;
  /** Ruta relativa a la empresa (`''` = inicio). */
  path: string;
  roles: readonly Role[];
  /** En celular va en la barra inferior; si no, dentro de «Más». */
  mobileBar: boolean;
}

/**
 * Navegación por rol (diseño «Estructura e inicio» y nota de navegación):
 * - Técnico: Inicio (+ Cuenta). No ve clientes ni equipos.
 * - Coordinador: Inicio, Órdenes, Clientes, Equipos y Miembros.
 * - Propietario: lo mismo + Configuración.
 * En celular, la barra inferior lleva Inicio, Órdenes, Clientes y Equipos; el resto va en «Más».
 * La API valida los permisos en cada request; esto solo ordena la interfaz.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Inicio', icon: 'home', path: '', roles: ['OWNER', 'COORDINATOR', 'TECHNICIAN'], mobileBar: true },
  { label: 'Órdenes', icon: 'clip', path: 'ordenes', roles: MANAGERS, mobileBar: true },
  { label: 'Clientes', icon: 'briefcase', path: 'clientes', roles: MANAGERS, mobileBar: true },
  { label: 'Equipos', icon: 'ac', path: 'equipos', roles: MANAGERS, mobileBar: true },
  { label: 'Miembros', icon: 'users', path: 'miembros', roles: MANAGERS, mobileBar: false },
  { label: 'Configuración', icon: 'sliders', path: 'configuracion', roles: ['OWNER'], mobileBar: false },
];

export function navFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}
