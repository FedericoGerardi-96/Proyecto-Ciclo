import { expect, test } from '@playwright/test';
import { emailsTo } from './outbox';
import { a11yViolations, PHONE } from './support';

/**
 * Recuperar la contraseña (ADR-007) desde el celular, con una cuenta propia
 * para no cambiarle la contraseña a las de la demo.
 */
test('una persona que olvidó su contraseña elige otra con el enlace del email', async ({
  browser,
}) => {
  const id = Date.now();
  const email = `olvido-${id}@ejemplo.example`;
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  await page.goto('/login');
  const created = await context.request.post('/api/v1/auth/register', {
    data: {
      companyName: 'Empresa Olvido',
      slug: `olvido-${id}`,
      ownerName: 'Persona Olvido',
      email,
      password: 'la clave que olvidó',
    },
  });
  expect(created.status()).toBe(201);
  await context.clearCookies();

  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('link', { name: 'Olvidé mi contraseña' }).click();
  await expect(page.getByRole('heading', { name: 'Recuperar contraseña' })).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue(email);
  expect.soft(await a11yViolations(page), 'Recuperar contraseña').toEqual([]);
  await page.getByRole('button', { name: 'Mandarme el enlace' }).click();
  await expect(page.getByRole('heading', { name: 'Revisá tu email' })).toBeFocused();
  expect.soft(await a11yViolations(page), 'Revisá tu email').toEqual([]);

  await expect.poll(async () => (await emailsTo(email)).length).toBe(1);
  const [message] = await emailsTo(email);
  const url = /http\S+\/contrasena#[A-Za-z0-9_-]{43}/.exec(message!.text)![0];

  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Elegí una contraseña nueva' })).toBeVisible();
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page.getByText('Elegí una contraseña.', { exact: true })).toBeVisible();
  expect.soft(await a11yViolations(page), 'Contraseña nueva, con error').toEqual([]);
  await page.getByRole('textbox', { name: 'Contraseña nueva' }).fill('una clave que recuerdo');
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();

  await expect(page).toHaveURL(/\/login\?motivo=contrasena$/);
  await expect(page.getByText('Cambiaste tu contraseña')).toBeVisible();
  expect.soft(await a11yViolations(page), 'Login después del cambio').toEqual([]);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill('una clave que recuerdo');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(new RegExp(`/olvido-${id}$`));

  // El enlace sirve una sola vez.
  await page.goto(url);
  await page.getByRole('textbox', { name: 'Contraseña nueva' }).fill('otra clave más larga');
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page.getByRole('heading', { name: 'Este enlace ya no sirve' })).toBeVisible();
  expect.soft(await a11yViolations(page), 'Enlace usado').toEqual([]);

  await context.close();
});
