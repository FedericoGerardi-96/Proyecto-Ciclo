import type { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guards';

/**
 * `login` y `register` son slugs reservados en la API, así que nunca chocan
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
  },
  { path: '**', redirectTo: '' },
];
