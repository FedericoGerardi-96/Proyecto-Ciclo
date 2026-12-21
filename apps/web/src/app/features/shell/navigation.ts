import type { Role } from '../../core/api/api';
import type { IconName } from '../../shared/ui/icon';

/** Roles que pueden entrar a una sección (`data.roles` de la ruta). Sin `roles`: todos. */
export const ROUTE_ROLES = 'roles';

/**
 * Pantallas de trabajo en la calle (`data.focus`): en celular no llevan la
 * barra inferior, porque usan ese lugar para su propia barra de acciones.
 */
export const ROUTE_FOCUS = 'focus';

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
 * - Técnico: Mis visitas, que es su inicio (+ Cuenta). No ve clientes ni equipos.
 * - Coordinador: Inicio, Órdenes, Mantenimientos, Clientes, Equipos, Mis visitas y Miembros.
 * - Propietario: lo mismo + Configuración.
 * «Mis visitas» también está en la oficina porque en empresas chicas el dueño sale a la calle.
 * En celular, la barra inferior lleva Inicio, Órdenes, Clientes y Equipos; el resto va en «Más»
 * (Mantenimientos también: se contacta desde el escritorio y el inicio tiene el acceso directo).
 * La API valida los permisos en cada request; esto solo ordena la interfaz.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Inicio', icon: 'home', path: '', roles: MANAGERS, mobileBar: true },
  { label: 'Mis visitas', icon: 'calendar', path: '', roles: ['TECHNICIAN'], mobileBar: true },
  { label: 'Órdenes', icon: 'clip', path: 'ordenes', roles: MANAGERS, mobileBar: true },
  { label: 'Mantenimientos', icon: 'repeat', path: 'mantenimientos', roles: MANAGERS, mobileBar: false },
  { label: 'Clientes', icon: 'briefcase', path: 'clientes', roles: MANAGERS, mobileBar: true },
  { label: 'Equipos', icon: 'ac', path: 'equipos', roles: MANAGERS, mobileBar: true },
  { label: 'Mis visitas', icon: 'calendar', path: 'visitas', roles: MANAGERS, mobileBar: false },
  { label: 'Miembros', icon: 'users', path: 'miembros', roles: MANAGERS, mobileBar: false },
  { label: 'Configuración', icon: 'sliders', path: 'configuracion', roles: ['OWNER'], mobileBar: false },
];

export function navFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}
