import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, type Routes, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { CurrentTenant } from '../../core/api/api';
import { TenantContextService } from '../../core/tenant/tenant-context.service';

/** Solo para specs: arma el router con las pantallas de gestión dentro de la empresa demo. */

@Component({ template: '<p>Otra pantalla</p>' })
export class OtherPage {}

export const TEST_TENANT: CurrentTenant = {
  id: 't1',
  name: 'ClimaSur',
  slug: 'climasur',
  timezone: 'America/Argentina/Buenos_Aires',
  role: 'COORDINATOR',
  settings: {
    primaryColor: '#0E7490',
    primaryContrastColor: '#FFFFFF',
    contactEmail: null,
    contactPhone: null,
    logoVersion: null,
  },
};

export interface BusinessTestBed {
  harness: RouterTestingHarness;
  http: HttpTestingController;
  /** Deja correr timers y effects sin esperar estabilidad (puede haber pedidos pendientes). */
  tick(ms?: number): Promise<void>;
  /** Espera a que se dibuje lo que llegó. */
  settle(): Promise<void>;
  el(): HTMLElement;
  done(): void;
}

/** Rutas `:slug/<path>` → componente; lo demás cae en `OtherPage`. */
export async function setUpBusiness(
  routes: Record<string, Type<unknown>>,
): Promise<BusinessTestBed> {
  const config: Routes = [
    ...Object.entries(routes).map(([path, component]) => ({ path: `:slug/${path}`, component })),
    { path: '**', component: OtherPage },
  ];
  TestBed.configureTestingModule({
    providers: [
      provideRouter(config, withComponentInputBinding()),
      provideHttpClient(),
      provideHttpClientTesting(),
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const context = TestBed.inject(TenantContextService);
  const entering = context.enter('climasur');
  http.expectOne('/api/v1/tenants/current').flush(TEST_TENANT);
  await entering;
  const harness = await RouterTestingHarness.create();

  const tick = async (ms = 0) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await new Promise((resolve) => setTimeout(resolve));
  };
  return {
    harness,
    http,
    tick,
    async settle() {
      for (let i = 0; i < 3; i++) {
        await tick();
        await harness.fixture.whenStable();
      }
    },
    el: () => harness.routeNativeElement!,
    done() {
      http.verify();
      context.leave();
    },
  };
}

/** Escribe en un campo como lo haría la persona. */
export function type(el: HTMLElement, selector: string, value: string): void {
  const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
  if (!input) throw new Error(`No existe el campo ${selector}`);
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

/**
 * Marca la opción cuya etiqueta contiene `label` (el `[value]` de los radios
 * de formularios reactivos no llega al DOM).
 */
export function choose(el: HTMLElement, label: string): void {
  const radio = [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find((r) =>
    r.closest('label')?.textContent!.includes(label),
  );
  if (!radio) throw new Error(`No existe la opción «${label}»`);
  radio.click();
}

export function button(el: HTMLElement, text: string): HTMLButtonElement {
  const found = [...el.querySelectorAll('button')].find((b) => b.textContent!.includes(text));
  if (!found) throw new Error(`No existe el botón «${text}»`);
  return found;
}

export function submit(el: HTMLElement): void {
  el.querySelector('form')!.dispatchEvent(new Event('submit'));
}

/** 422 de la API con errores por campo. */
export const validationError = (fields: Record<string, string[]>) => ({
  body: { error: { code: 'VALIDATION_FAILED', message: 'Datos inválidos', details: { fields } } },
  opts: { status: 422, statusText: 'Unprocessable Entity' },
});
