import type { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guards';
import { MANAGERS, ROUTE_ROLES } from './features/shell/navigation';

/**
 * `login` y `registro` son slugs reservados en la API, así que nunca chocan
 * con la ruta de una empresa (`/:slug`).
 */
export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    title: 'Iniciar sesión · Ciclo',
    loadComponent: () => import('./features/access/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'registro',
    canActivate: [guestGuard],
    title: 'Registrar mi empresa · Ciclo',
    loadComponent: () => import('./features/access/register.page').then((m) => m.RegisterPage),
  },
  {
    path: '',
    pathMatch: 'full',
    canActivate: [authGuard],
    title: 'Elegir empresa · Ciclo',
    loadComponent: () => import('./features/access/company-picker.page').then((m) => m.CompanyPickerPage),
  },
  {
    path: ':slug',
    canActivate: [authGuard],
    loadComponent: () => import('./features/shell/tenant-shell.page').then((m) => m.TenantShellPage),
    // Los permisos por rol los resuelve el shell con `data.roles` (muestra «Sin permiso»).
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Inicio · Ciclo',
        loadComponent: () => import('./features/home/home.page').then((m) => m.HomePage),
      },
      {
        path: 'miembros',
        title: 'Miembros · Ciclo',
        data: { [ROUTE_ROLES]: MANAGERS },
        loadComponent: () => import('./features/members/members.page').then((m) => m.MembersPage),
      },
      {
        path: 'configuracion',
        title: 'Configuración de marca · Ciclo',
        data: { [ROUTE_ROLES]: ['OWNER'] },
        loadComponent: () => import('./features/brand/brand-settings.page').then((m) => m.BrandSettingsPage),
      },
      {
        path: 'cuenta',
        title: 'Cuenta · Ciclo',
        loadComponent: () => import('./features/account/account.page').then((m) => m.AccountPage),
      },
      { path: '**', redirectTo: '' },
    ],
  },
  { path: '**', redirectTo: '' },
];
