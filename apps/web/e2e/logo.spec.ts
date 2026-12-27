import { expect, type Page, test } from '@playwright/test';
import { a11yViolations, PEOPLE, signIn } from './support';

/** Imagen dibujada en el navegador, más grande que lo que acepta la API. */
async function drawLogo(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2400;
    canvas.height = 800;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#0E7490';
    context.fillRect(0, 0, 2400, 800);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  return Buffer.from(base64, 'base64');
}

test('la propietaria carga el logo, su equipo lo ve y otra empresa no', async ({ browser }) => {
  const { context, page } = await signIn(browser, PEOPLE.owner);
  await page.goto('/climasur/configuracion');
  const headerLogo = page.locator('header img');
  await expect(page.getByRole('button', { name: 'Subir logo' })).toBeVisible();
  await expect(headerLogo).toHaveCount(0);

  const file = page.locator('input[type="file"]');
  await file.setInputFiles({ name: 'nota.png', mimeType: 'image/png', buffer: Buffer.from('no soy una imagen') });
  await expect(page.getByText('No pudimos abrir ese archivo.')).toBeVisible();
  expect.soft(await a11yViolations(page), 'Archivo que no es imagen').toEqual([]);

  await file.setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: await drawLogo(page) });
  await expect(page.getByText('Logo guardado.')).toBeVisible();
  await expect(headerLogo).toBeVisible();
  // Se achicó en el navegador, sin deformarse.
  await expect
    .poll(() => headerLogo.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]))
    .toEqual([512, 171]);
  expect.soft(await a11yViolations(page), 'Marca con logo').toEqual([]);

  const technician = await signIn(browser, PEOPLE.technician);
  await expect(technician.page.locator('header img')).toBeVisible();
  await technician.context.close();
  const other = await signIn(browser, PEOPLE.otherCompany);
  await expect(other.page.locator('header')).toContainText('Frío Norte');
  await expect(other.page.locator('header img')).toHaveCount(0);
  await other.context.close();

  await page.getByRole('button', { name: 'Quitar logo' }).click();
  await expect(page.getByText('Logo quitado.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Subir logo' })).toBeFocused();
  await expect(headerLogo).toHaveCount(0);
  await context.close();
});
