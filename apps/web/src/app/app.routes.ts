import type { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guards';
import { MANAGERS, ROUTE_FOCUS, ROUTE_ROLES } from './features/shell/navigation';

/**
 * `login`, `registro`, `recuperar`, `contrasena` e `invitacion` son slugs reservados en la API, así que
 * nunca chocan con la ruta de una empresa (`/:slug`).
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
    path: 'recuperar',
    canActivate: [guestGuard],
    title: 'Recuperar contraseña · Ciclo',
    loadComponent: () =>
      import('./features/access/forgot-password.page').then((m) => m.ForgotPasswordPage),
  },
  {
    // Pública: el enlace del email sirve con o sin sesión (ADR-007). El token va en el fragmento.
    path: 'contrasena',
    title: 'Contraseña nueva · Ciclo',
    loadComponent: () =>
      import('./features/access/reset-password.page').then((m) => m.ResetPasswordPage),
  },
  {
    // Pública: sirve con o sin sesión (ADR-006). El token va en el fragmento.
    path: 'invitacion',
    title: 'Invitación · Ciclo',
    loadComponent: () => import('./features/access/invitation.page').then((m) => m.InvitationPage),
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
        // Órdenes de trabajo para la oficina (Hito 3). La API exige propietario o coordinador.
        path: 'ordenes',
        data: { [ROUTE_ROLES]: MANAGERS },
        children: [
          {
            path: '',
            title: 'Órdenes · Ciclo',
            loadComponent: () => import('./features/work-orders/work-orders-list.page').then((m) => m.WorkOrdersListPage),
          },
          {
            path: 'agenda',
            title: 'Agenda · Ciclo',
            loadComponent: () => import('./features/work-orders/agenda.page').then((m) => m.AgendaPage),
          },
          {
            path: 'nueva',
            title: 'Nueva orden · Ciclo',
            loadComponent: () => import('./features/work-orders/work-order-form.page').then((m) => m.WorkOrderFormPage),
          },
          {
            path: ':orderId',
            title: 'Orden · Ciclo',
            loadComponent: () => import('./features/work-orders/work-order.page').then((m) => m.WorkOrderPage),
          },
          {
            path: ':orderId/editar',
            title: 'Editar orden · Ciclo',
            loadComponent: () => import('./features/work-orders/work-order-form.page').then((m) => m.WorkOrderFormPage),
          },
        ],
      },
      {
        // Próximo mantenimiento (Hito 4): a quién escribirle. La API exige propietario o coordinador.
        path: 'mantenimientos',
        title: 'Mantenimientos · Ciclo',
        data: { [ROUTE_ROLES]: MANAGERS },
        loadComponent: () => import('./features/maintenance/maintenance.page').then((m) => m.MaintenancePage),
      },
      {
        // Visitas asignadas a quien está logueado (Hito 3), cualquier rol. Para el técnico, la lista es su inicio.
        path: 'visitas',
        children: [
          {
            path: '',
            title: 'Mis visitas · Ciclo',
            loadComponent: () => import('./features/visits/my-visits.page').then((m) => m.MyVisitsPage),
          },
          {
            path: ':visitId',
            title: 'Visita · Ciclo',
            data: { [ROUTE_FOCUS]: true },
            loadComponent: () => import('./features/visits/visit.page').then((m) => m.VisitPage),
          },
          {
            path: ':visitId/trabajo',
            title: 'Trabajo · Ciclo',
            data: { [ROUTE_FOCUS]: true },
            loadComponent: () => import('./features/visits/visit-work.page').then((m) => m.VisitWorkPage),
          },
        ],
      },
      {
        // Clientes y sus sedes (Hito 2). La API exige propietario o coordinador.
        path: 'clientes',
        data: { [ROUTE_ROLES]: MANAGERS },
        children: [
          {
            path: '',
            title: 'Clientes · Ciclo',
            loadComponent: () => import('./features/business/customers/customers-list.page').then((m) => m.CustomersListPage),
          },
          {
            path: 'nuevo',
            title: 'Nuevo cliente · Ciclo',
            loadComponent: () => import('./features/business/customers/customer-form.page').then((m) => m.CustomerFormPage),
          },
          {
            path: ':customerId',
            title: 'Cliente · Ciclo',
            loadComponent: () => import('./features/business/customers/customer.page').then((m) => m.CustomerPage),
          },
          {
            path: ':customerId/editar',
            title: 'Editar cliente · Ciclo',
            loadComponent: () => import('./features/business/customers/customer-form.page').then((m) => m.CustomerFormPage),
          },
          {
            path: ':customerId/sedes/nueva',
            title: 'Nueva sede · Ciclo',
            loadComponent: () => import('./features/business/sites/site-form.page').then((m) => m.SiteFormPage),
          },
          {
            path: ':customerId/sedes/:siteId',
            title: 'Sede · Ciclo',
            loadComponent: () => import('./features/business/sites/site.page').then((m) => m.SitePage),
          },
          {
            path: ':customerId/sedes/:siteId/editar',
            title: 'Editar sede · Ciclo',
            loadComponent: () => import('./features/business/sites/site-form.page').then((m) => m.SiteFormPage),
          },
        ],
      },
      {
        path: 'equipos',
        data: { [ROUTE_ROLES]: MANAGERS },
        children: [
          {
            path: '',
            title: 'Equipos · Ciclo',
            loadComponent: () => import('./features/business/equipment/equipment-list.page').then((m) => m.EquipmentListPage),
          },
          {
            path: 'nuevo',
            title: 'Nuevo equipo · Ciclo',
            loadComponent: () => import('./features/business/equipment/equipment-form.page').then((m) => m.EquipmentFormPage),
          },
          {
            path: ':equipmentId',
            title: 'Equipo · Ciclo',
            loadComponent: () => import('./features/business/equipment/equipment.page').then((m) => m.EquipmentPage),
          },
          {
            path: ':equipmentId/editar',
            title: 'Editar equipo · Ciclo',
            loadComponent: () => import('./features/business/equipment/equipment-form.page').then((m) => m.EquipmentFormPage),
          },
        ],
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
