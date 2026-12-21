import { expect, type Page, test } from '@playwright/test';
import { a11yViolations, PEOPLE, PHONE, signIn } from './support';

/**
 * Revisión automática de accesibilidad (WCAG 2.1 AA, axe-core) de las
 * pantallas de órdenes y visitas. No reemplaza la revisión a mano (teclado,
 * lector de pantalla), pero detecta contraste, nombres y roles faltantes.
 */
async function check(page: Page, screen: string): Promise<void> {
  await page.waitForLoadState('networkidle');
  expect.soft(await a11yViolations(page), screen).toEqual([]);
}

test('pantallas de la oficina', async ({ browser }) => {
  const { context, page } = await signIn(browser, PEOPLE.owner);

  await page.goto('/climasur');
  await check(page, 'Inicio');
  await page.goto('/climasur/ordenes');
  await check(page, 'Órdenes');
  await page.goto('/climasur/ordenes/agenda');
  await check(page, 'Agenda');
  await page.goto('/climasur/ordenes/nueva');
  await check(page, 'Nueva orden');
  await page
    .getByRole('button', { name: 'Agendar visita' })
    .or(page.getByRole('button', { name: 'Guardar sin agendar' }))
    .click();
  await check(page, 'Nueva orden con errores');

  await page.goto('/climasur/ordenes');
  await page.locator('main a[href*="/climasur/ordenes/0"]').first().click();
  await check(page, 'Ficha de la orden');

  await page.goto('/climasur/mantenimientos');
  await check(page, 'Mantenimientos');
  await page.getByRole('button', { name: /^Contactar a / }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await check(page, 'Hoja de contacto');

  await page.goto('/climasur/equipos');
  await page.locator('main a[href*="/climasur/equipos/0"]').first().click();
  await expect(page.getByRole('heading', { name: 'Próximo mantenimiento' })).toBeVisible();
  await check(page, 'Ficha del equipo');

  await context.close();
});

test('pantallas del técnico en el celular', async ({ browser }) => {
  const { context, page } = await signIn(browser, PEOPLE.technician, PHONE);

  await check(page, 'Mis visitas · Hoy');
  await page.getByRole('tab', { name: 'Próximas' }).click();
  await check(page, 'Mis visitas · Próximas');
  await page.getByRole('tab', { name: 'Historial' }).click();
  await check(page, 'Mis visitas · Historial');

  await page.getByRole('tab', { name: /Hoy/ }).click();
  await page.locator('a[href*="/climasur/visitas/0"]:not([href$="/trabajo"])').first().click();
  await expect(page.getByRole('link', { name: 'Mis visitas' }).first()).toBeVisible();
  await check(page, 'Ficha de la visita');

  await page.goto('/climasur');
  await page.getByRole('link', { name: 'Seguir con la visita' }).first().click();
  await expect(page.getByRole('heading', { name: 'Pasos' })).toBeVisible();
  await check(page, 'Trabajo');

  // Teclado: un paso se marca con la barra espaciadora (y recién cuando la API confirma).
  const step = page.getByRole('checkbox').first();
  const wasChecked = await step.isChecked();
  await step.focus();
  await page.keyboard.press('Space');
  await expect(step).toBeChecked({ checked: !wasChecked });

  await page.getByRole('button', { name: 'Finalizar visita' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await check(page, 'Hoja de lo que falta');
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click();

  const pause = page.getByRole('button', { name: 'Pausar' });
  await pause.click();
  await check(page, 'Hoja de pausa');

  // La hoja se cierra con Escape y el foco vuelve al botón que la abrió.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(pause).toBeFocused();

  await context.close();
});
