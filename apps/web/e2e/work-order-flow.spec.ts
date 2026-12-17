import { expect, test } from '@playwright/test';
import { PEOPLE, PHONE, signIn } from './support';

/**
 * Entregable del Hito 3: flujo vertical completo, de la orden a la
 * intervención cerrada en el historial del equipo (especificación §16 y §15.3).
 */
test('la oficina agenda una orden, el técnico la hace desde el celular y queda en el historial del equipo', async ({
  browser,
}) => {
  const result = `Se limpió el filtro y se cargó gas. Prueba E2E ${Date.now()}.`;

  // 1. La propietaria crea la orden y se la asigna a Diego para hoy.
  const office = await signIn(browser, PEOPLE.owner);
  const page = office.page;
  await page.goto('/climasur/ordenes/nueva');
  await page.getByLabel('Cliente o sede').fill('Juan');
  await page.getByRole('button', { name: /Juan Pérez/ }).click();
  const site = page.getByRole('button', { name: /Av\. Cabildo 2150/ });
  if (await site.isVisible()) await site.click();
  await page.getByRole('radio', { name: /BGH/ }).check();
  await page.getByRole('radio', { name: 'Reparación' }).check();
  await page.getByLabel('¿Qué contó el cliente?').fill('El split del living no enfría.');
  await page.getByRole('button', { name: 'Hoy', exact: true }).click();
  await page.getByRole('radio', { name: /Diego Ruiz/ }).check();
  await page.getByRole('button', { name: 'Agendar visita' }).click();

  await expect(page).toHaveURL(/\/climasur\/ordenes\/[0-9a-f-]{36}$/);
  const orderId = page.url().split('/').pop()!;
  await expect(page.getByText('Agendada').first()).toBeVisible();

  // 2. Diego la ve en «Hoy», la empieza y la hace desde el celular.
  const field = await signIn(browser, PEOPLE.technician, PHONE);
  const phone = field.page;
  await expect(phone.getByRole('heading', { name: 'Mis visitas' })).toBeVisible();
  await phone.locator(`a[href$="/visitas/${orderId}"]`).first().click();
  await phone.getByRole('button', { name: 'Empezar visita' }).click();
  await expect(phone).toHaveURL(new RegExp(`/visitas/${orderId}/trabajo$`));
  await expect(phone.getByRole('heading', { name: 'Pasos' })).toBeVisible();

  // El checkbox real está oculto: se toca su etiqueta, como con el dedo.
  const steps = phone.getByRole('checkbox');
  const tap = (i: number) => steps.nth(i).locator('xpath=ancestor::label').click();
  const count = await steps.count();
  expect(count).toBeGreaterThan(0);

  // Sin conexión, el paso no se marca y se puede reintentar sin duplicar nada.
  await phone.route('**/checklist/**', (route) => route.abort('internetdisconnected'));
  await tap(0);
  await expect(phone.getByText('No se guardó. Este paso sigue como estaba.')).toBeVisible();
  await expect(steps.first()).not.toBeChecked();
  await phone.unroute('**/checklist/**');
  await phone.getByRole('button', { name: 'Reintentar' }).first().click();
  await expect(steps.first()).toBeChecked();

  for (let i = 1; i < count; i++) {
    await tap(i);
    await expect(steps.nth(i)).toBeChecked();
  }

  await phone.getByRole('textbox', { name: '¿Qué hiciste?' }).fill(result);
  await phone.getByRole('textbox', { name: '¿Qué hiciste?' }).blur();
  await expect(
    phone.getByRole('region', { name: '¿Qué hiciste?' }).getByText('Guardado', { exact: true }),
  ).toBeVisible();

  await phone.getByRole('button', { name: 'Finalizar visita' }).click();
  const confirm = phone.getByRole('dialog');
  await expect(confirm.getByText(result)).toBeVisible();
  await confirm.getByRole('button', { name: 'Finalizar visita' }).click();
  await expect(phone.getByRole('heading', { name: 'Visita finalizada' })).toBeVisible();
  await field.context.close();

  // 3. La oficina ve la orden finalizada y la intervención en el historial del equipo.
  await page.reload();
  await expect(page.getByText('Finalizada').first()).toBeVisible();
  await page.locator('a[href*="/climasur/equipos/"]').first().click();
  const history = page.getByRole('region', { name: 'Historial de servicio' });
  await expect(history.getByText(result)).toBeVisible();
  await office.context.close();
});

test('una persona de otra empresa no ve una visita aunque tenga la dirección', async ({
  browser,
}) => {
  // Una visita de Diego (datos demo), tomada de su propia lista.
  const tech = await signIn(browser, PEOPLE.technician, PHONE);
  const link = tech.page.locator('a[href*="/climasur/visitas/"]').first();
  const href = (await link.getAttribute('href'))!;
  await tech.context.close();

  // Otra empresa: Bruno no es miembro de ClimaSur.
  const other = await signIn(browser, PEOPLE.otherCompany);
  await other.page.goto(href);
  await expect(
    other.page.getByRole('heading', { name: 'No encontramos esa empresa' }),
  ).toBeVisible();
  await expect(other.page.locator('main')).not.toContainText('Mis visitas');
  await other.context.close();
});
