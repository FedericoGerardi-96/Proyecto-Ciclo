import { expect, type Page, test } from '@playwright/test';
import { a11yViolations, PEOPLE, PHONE, signIn } from './support';

/** Día de la empresa demo (Buenos Aires) dentro de `days` días, como YYYY-MM-DD. */
function companyDay(days: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(
    Date.now() + days * 86_400_000,
  );
}

/** La oficina crea una orden para el roof top del consorcio y se la asigna a Diego para hoy. */
async function scheduleForDiego(page: Page): Promise<string> {
  await page.goto('/climasur/ordenes/nueva');
  await page.getByLabel('Cliente o sede').fill('Rivadavia');
  await page.getByRole('button', { name: /Consorcio Rivadavia 4520/ }).click();
  await page.getByRole('radio', { name: /Roof top Carrier/ }).check();
  await page.getByRole('radio', { name: 'Reparación' }).check();
  await page.getByLabel('¿Qué contó el cliente?').fill('El roof top hace ruido al arrancar.');
  await page.getByRole('button', { name: 'Hoy', exact: true }).click();
  await page.getByRole('radio', { name: /Diego Ruiz/ }).check();
  await page.getByRole('button', { name: 'Agendar visita' }).click();
  await expect(page).toHaveURL(/\/climasur\/ordenes\/[0-9a-f-]{36}$/);
  return page.url().split('/').pop()!;
}

/**
 * Entregable del Hito 4 (§16): el técnico sugiere el próximo mantenimiento al
 * finalizar, la oficina lo ve en «Para contactar», anota que el cliente
 * confirmó y queda una orden nueva vinculada al plan.
 */
test('el técnico sugiere el próximo mantenimiento, la oficina contacta al cliente y crea la visita', async ({
  browser,
}) => {
  const due = companyDay(10);

  // 1. Diego hace la visita y, al finalizar, sugiere volver en 10 días.
  const office = await signIn(browser, PEOPLE.owner);
  const page = office.page;
  const orderId = await scheduleForDiego(page);

  const field = await signIn(browser, PEOPLE.technician, PHONE);
  const phone = field.page;
  await phone.locator(`a[href$="/visitas/${orderId}"]`).first().click();
  await phone.getByRole('button', { name: 'Empezar visita' }).click();
  await expect(phone.getByRole('heading', { name: 'Pasos' })).toBeVisible();
  const steps = phone.getByRole('checkbox');
  const count = await steps.count();
  for (let i = 0; i < count; i++) {
    await steps.nth(i).locator('xpath=ancestor::label').click();
    await expect(steps.nth(i)).toBeChecked();
  }
  await phone.getByRole('textbox', { name: '¿Qué hiciste?' }).fill('Se ajustó el ventilador.');
  await phone.getByRole('textbox', { name: '¿Qué hiciste?' }).blur();
  await expect(
    phone.getByRole('region', { name: '¿Qué hiciste?' }).getByText('Guardado', { exact: true }),
  ).toBeVisible();

  await phone.getByRole('button', { name: 'Finalizar visita' }).click();
  const finish = phone.getByRole('dialog');
  await expect(finish.getByText('Sin sugerir')).toBeVisible();
  await finish.getByText('Otra fecha', { exact: true }).click();
  await finish.getByLabel('Fecha sugerida').fill(due);
  await expect(finish.getByText(/^Sugerido para el /)).toBeVisible();
  expect
    .soft(await a11yViolations(phone, '[role="dialog"]'), 'Finalizar con próximo mantenimiento')
    .toEqual([]);
  await finish.getByRole('button', { name: 'Finalizar visita' }).click();
  await expect(phone.getByRole('heading', { name: 'Visita finalizada' })).toBeVisible();
  await field.context.close();

  // 2. La oficina lo ve en «Para contactar» y anota que el cliente confirmó.
  await page.goto('/climasur/mantenimientos');
  await page.getByLabel('Buscar por cliente, dirección o teléfono').fill('Rivadavia');
  await page.getByRole('button', { name: 'Contactar a Consorcio Rivadavia 4520' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Roof top Carrier, terraza')).toBeVisible();
  await sheet
    .getByRole('button', { name: /^Registrar (sin WhatsApp|contacto por otro medio)$/ })
    .click();
  await expect(sheet.getByRole('heading', { name: 'Registrar un contacto' })).toBeVisible();
  await sheet.getByRole('radio', { name: /^Confirmó/ }).check();
  await sheet.getByRole('textbox', { name: /^Nota/ }).fill('Prefiere a la mañana.');
  await sheet.getByRole('button', { name: 'Seguir: crear la visita' }).click();

  // 3. Crea la visita para mañana con Diego: una orden nueva, vinculada al plan.
  await expect(sheet.getByRole('heading', { name: 'Crear la visita' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Mañana', exact: true }).click();
  await sheet.getByRole('radio', { name: /Diego Ruiz/ }).check();
  await sheet.getByRole('button', { name: 'Agendar visita' }).click();
  await expect(
    sheet.getByText('Se creó la orden y el mantenimiento quedó confirmado.'),
  ).toBeVisible();
  await sheet.getByRole('link', { name: 'Ver la orden' }).click();

  await expect(page.getByRole('heading', { name: /Mantenimiento preventivo/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Creada desde un mantenimiento/ })).toBeVisible();
  await expect(page.getByText('Agendada').first()).toBeVisible();

  // 4. Ya no está para contactar: quedó en «Confirmados» con su orden.
  await page.goto('/climasur/mantenimientos?vista=confirmados&q=Rivadavia');
  const confirmed = page.getByRole('listitem').filter({ hasText: 'Consorcio Rivadavia 4520' });
  await expect(confirmed.getByText('Confirmó').first()).toBeVisible();
  await expect(confirmed.getByRole('link', { name: /^Orden #/ }).first()).toBeVisible();
  await office.context.close();
});
