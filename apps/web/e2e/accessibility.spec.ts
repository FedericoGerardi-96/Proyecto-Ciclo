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
  await page
    .getByRole('button', { name: /^Contactar a / })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await check(page, 'Hoja de contacto');
  const sheet = page.getByRole('dialog');
  await sheet
    .getByRole('button', { name: /^Registrar (sin WhatsApp|contacto por otro medio)$/ })
    .click();
  await sheet.getByRole('radio', { name: /^No quiere/ }).check();
  await check(page, 'Hoja de registrar, con motivos');
  await sheet.getByRole('button', { name: 'Cerrar', exact: true }).click();

  await page
    .getByRole('button', { name: /^Más acciones para / })
    .first()
    .click();
  await page.getByRole('button', { name: 'Confirmar y crear la visita' }).click();
  await expect(sheet.getByRole('heading', { name: 'Crear la visita' })).toBeVisible();
  // Sin descripción no se manda nada: se ve el error.
  await sheet.getByRole('textbox', { name: /^Descripción/ }).fill('');
  await sheet.getByRole('button', { name: 'Crear sin agendar' }).click();
  await expect(sheet.getByText('Contá qué hay que hacer.')).toBeVisible();
  await check(page, 'Hoja de confirmar, con error');
  await sheet.getByRole('button', { name: 'Cancelar' }).click();

  await page
    .getByRole('button', { name: /^Más acciones: / })
    .first()
    .click();
  await page.getByRole('button', { name: 'Cambiar fecha' }).click();
  await expect(sheet.getByRole('heading', { name: 'Cambiar la fecha sugerida' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Guardar fecha' }).click();
  await check(page, 'Hoja de cambiar fecha, con error');
  await sheet.getByRole('button', { name: 'Cancelar' }).click();

  // Estados vacíos y de solo lectura.
  await page.goto('/climasur/mantenimientos?vista=descartados');
  await check(page, 'Mantenimientos · Descartados');
  await page.goto('/climasur/mantenimientos?q=sin-resultados-zzz');
  await expect(
    page.getByRole('heading', { name: 'No encontramos mantenimientos así' }),
  ).toBeVisible();
  await check(page, 'Mantenimientos · Sin resultados');

  await page.goto('/climasur/equipos');
  await page.locator('main a[href*="/climasur/equipos/0"]').first().click();
  await expect(page.getByRole('heading', { name: 'Próximo mantenimiento' })).toBeVisible();
  await check(page, 'Ficha del equipo');

  await context.close();
});

test('la oficina en el celular: inicio, «Más» y Mantenimientos', async ({ browser }) => {
  const { context, page } = await signIn(browser, PEOPLE.owner, PHONE);

  await page.goto('/climasur');
  await expect(page.getByRole('list', { name: 'Resumen' })).toBeVisible();
  await check(page, 'Inicio en el celular');

  // La barra de abajo lleva lo de todos los días; Mantenimientos va en «Más».
  const bar = page.getByRole('navigation', { name: 'Secciones' }).last();
  await expect(bar.getByRole('link')).toHaveText([
    'Inicio',
    'Órdenes',
    'Clientes',
    'Equipos',
    'Más',
  ]);
  await bar.getByRole('link', { name: 'Más' }).click();
  await page.getByRole('link', { name: 'Mantenimientos' }).click();
  await expect(page.getByRole('heading', { name: 'Mantenimientos', level: 1 })).toBeVisible();
  await check(page, 'Mantenimientos en el celular');

  await page
    .getByRole('button', { name: /^Contactar a / })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await check(page, 'Hoja de contacto en el celular');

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
