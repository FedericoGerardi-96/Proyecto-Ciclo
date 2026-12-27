import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { Me, Role } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { MANAGERS, ROUTE_FOCUS, ROUTE_ROLES } from './navigation';
import { TenantShellPage } from './tenant-shell.page';

@Component({ template: '<p>Contenido de la sección</p>' })
class Section {}

const me: Me = {
  user: { id: 'u1', email: 'carlos@climasur.example', displayName: 'Carlos Gómez' },
  memberships: [
    {
      id: 'm1',
      role: 'COORDINATOR',
      tenant: { id: 't1', name: 'ClimaSur', slug: 'climasur', status: 'ACTIVE', primaryColor: '#0E7490', primaryContrastColor: '#FFFFFF' },
    },
  ],
};

describe('TenantShellPage', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  const enterAs = async (role: Role, url: string) => {
    harness = await RouterTestingHarness.create();
    const navigating = harness.navigateByUrl(url);
    // El shell pide la empresa desde un effect, después del primer render.
    let requests = http.match('/api/v1/tenants/current');
    for (let i = 0; i < 20 && requests.length === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      requests = http.match('/api/v1/tenants/current');
    }
    expect(requests).toHaveLength(1);
    requests[0]!.flush({
      id: 't1',
      name: 'ClimaSur',
      slug: 'climasur',
      timezone: 'America/Argentina/Buenos_Aires',
      role,
      settings: { primaryColor: '#0E7490', primaryContrastColor: '#FFFFFF', contactEmail: null, contactPhone: null, logoVersion: null },
    });
    await navigating;
    await new Promise((resolve) => setTimeout(resolve));
    await harness.fixture.whenStable();
    return harness.routeNativeElement!;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            {
              path: ':slug',
              component: TenantShellPage,
              children: [
                { path: '', component: Section },
                { path: 'miembros', component: Section, data: { [ROUTE_ROLES]: MANAGERS } },
                { path: 'configuracion', component: Section, data: { [ROUTE_ROLES]: ['OWNER'] } },
                { path: 'visitas/:id', component: Section, data: { [ROUTE_FOCUS]: true } },
              ],
            },
          ],
          withComponentInputBinding(),
        ),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SessionService, useValue: { me: signal(me), logout: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('arma el menú según el rol', async () => {
    const el = await enterAs('COORDINATOR', '/climasur');
    const [desktop, mobile] = [...el.querySelectorAll('nav[aria-label="Secciones"]')];
    const labels = (nav: Element | undefined) => [...nav!.querySelectorAll('a')].map((a) => a.textContent!.trim());
    expect(labels(desktop)).toEqual([
      'Inicio',
      'Órdenes',
      'Mantenimientos',
      'Clientes',
      'Equipos',
      'Mis visitas',
      'Miembros',
    ]);
    // En celular, Mis visitas y Miembros van dentro de «Más».
    expect(labels(mobile)).toEqual(['Inicio', 'Órdenes', 'Clientes', 'Equipos', 'Más']);
  });

  it('al técnico le muestra Mis visitas como inicio, sin Clientes ni Equipos', async () => {
    const el = await enterAs('TECHNICIAN', '/climasur');
    const [desktop, mobile] = [...el.querySelectorAll('nav[aria-label="Secciones"]')];
    const labels = (nav: Element | undefined) => [...nav!.querySelectorAll('a')].map((a) => a.textContent!.trim());
    expect(labels(desktop)).toEqual(['Mis visitas']);
    expect(labels(mobile)).toEqual(['Mis visitas', 'Cuenta']);
  });

  it('en una pantalla de trabajo no muestra la barra inferior del celular', async () => {
    const el = await enterAs('TECHNICIAN', '/climasur/visitas/v1');
    expect(el.textContent).toContain('Contenido de la sección');
    expect(el.querySelectorAll('nav[aria-label="Secciones"]')).toHaveLength(1);
  });

  it('muestra la sección si el rol puede verla', async () => {
    const el = await enterAs('COORDINATOR', '/climasur/miembros');
    expect(el.textContent).toContain('Contenido de la sección');
    expect(el.textContent).not.toContain('No tenés permiso');
  });

  it('muestra «Sin permiso» si entra por link directo a una sección de otro rol', async () => {
    const el = await enterAs('COORDINATOR', '/climasur/configuracion');
    expect(el.textContent).toContain('No tenés permiso para ver esta sección');
    expect(el.textContent).not.toContain('Contenido de la sección');
  });
});
