import { expect, test } from '@playwright/test';
import { a11yViolations, PEOPLE, PHONE, signIn } from './support';

/**
 * Invitaciones al personal (ADR-006): la propietaria invita a un técnico, le
 * pasa el enlace y la persona crea su cuenta desde el celular. El email es
 * único por corrida para no depender del estado de la base.
 */
test('la propietaria invita a un técnico y él entra con el enlace', async ({ browser }) => {
  const email = `tecnico-${Date.now()}@climasur.example`;
  const office = await signIn(browser, PEOPLE.owner);
  const { page } = office;

  await page.goto('/climasur/miembros');
  await page.getByRole('button', { name: 'Invitar persona' }).click();
  const sheet = page.getByRole('dialog', { name: 'Invitar persona' });
  await sheet.getByLabel('Email de la persona').fill(email);
  await sheet.getByRole('radio', { name: /Técnico/ }).check();
  await page.waitForLoadState('networkidle');
  expect.soft(await a11yViolations(page), 'Hoja «Invitar persona»').toEqual([]);
  await sheet.getByRole('button', { name: 'Crear invitación' }).click();

  const ready = page.getByRole('dialog', { name: 'Invitación lista' });
  const url = await ready.getByLabel('Enlace de invitación').inputValue();
  expect(url).toMatch(/\/invitacion#[A-Za-z0-9_-]{43}$/);
  expect.soft(await a11yViolations(page), 'Hoja «Invitación lista»').toEqual([]);
  await ready.getByRole('button', { name: 'Listo' }).click();
  await expect(page.getByRole('region', { name: 'Invitaciones pendientes' })).toContainText(email);

  // La persona abre el enlace en su celular, sin cuenta.
  const phone = await browser.newContext(PHONE);
  const invitee = await phone.newPage();
  await invitee.goto(url);
  await expect(
    invitee.getByRole('heading', { name: 'Te invitaron a sumarte como técnico' }),
  ).toBeVisible();
  await invitee.waitForLoadState('networkidle');
  expect.soft(await a11yViolations(invitee), 'Aceptar invitación').toEqual([]);

  await invitee.getByLabel('Tu nombre y apellido').fill('Técnico Nuevo');
  await invitee.getByLabel('Elegí una contraseña').fill('una clave para la prueba');
  await invitee.getByRole('button', { name: 'Crear cuenta y entrar' }).click();
  await expect(invitee).toHaveURL(/\/climasur$/);
  await expect(invitee.getByRole('heading', { name: 'Mis visitas' })).toBeVisible();

  // El enlace sirve una sola vez.
  await invitee.goto(url);
  await expect(invitee.getByRole('heading', { name: 'Esta invitación ya se usó' })).toBeVisible();

  // En la oficina aparece como miembro y la propietaria le puede quitar el acceso.
  await page.reload();
  await expect(page.getByRole('region', { name: 'Invitaciones pendientes' })).toHaveCount(0);
  const row = page.getByRole('row', { name: /Técnico Nuevo/ });
  await row.getByRole('button', { name: /Quitar acceso/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Quitar acceso' }).click();
  await expect(row).toContainText('Sin acceso');

  await invitee.goto('/climasur');
  await expect(invitee.getByRole('heading', { name: 'No encontramos esa empresa' })).toBeVisible();

  await phone.close();
  await office.context.close();
});
