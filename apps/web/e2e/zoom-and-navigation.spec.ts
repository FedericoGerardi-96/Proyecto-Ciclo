import { expect, type Page, test } from '@playwright/test';
import { a11yViolations, PEOPLE, signIn } from './support';

/** Ventana de 1280×1024 con zoom: lo que ve el navegador al 200 % y al 400 % (WCAG 1.4.4 y 1.4.10). */
const ZOOM = { '200 %': { width: 640, height: 512 }, '400 %': { width: 320, height: 256 } };

const OFFICE = [
  '',
  'ordenes',
  'ordenes/agenda',
  'ordenes/nueva',
  'mantenimientos',
  'clientes',
  'clientes/nuevo',
  'equipos',
  'equipos/nuevo',
  'miembros',
  'configuracion',
  'cuenta',
];

/** Nada obliga a mover la página de costado, y lo fijo deja ver al menos la mitad de la ventana. */
async function checkLayout(page: Page, screen: string): Promise<void> {
  await page.waitForLoadState('networkidle');
  const layout = await page.evaluate(() => {
    const fixed = [...document.querySelectorAll<HTMLElement>('body *')].filter((el) => {
      const { position } = getComputedStyle(el);
      return (position === 'fixed' || position === 'sticky') && el.getBoundingClientRect().width > innerWidth / 2;
    });
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      covered: fixed.reduce((sum, el) => sum + el.offsetHeight, 0) / innerHeight,
    };
  });
  expect.soft(layout.overflow, `${screen}: desborde horizontal en px`).toBeLessThanOrEqual(0);
  expect.soft(layout.covered, `${screen}: parte tapada por barras fijas`).toBeLessThan(0.5);
}

for (const [zoom, viewport] of Object.entries(ZOOM)) {
  test(`con zoom al ${zoom} todo entra a lo ancho`, async ({ browser }) => {
    const owner = await signIn(browser, PEOPLE.owner, { viewport });
    for (const path of OFFICE) {
      await owner.page.goto(`/climasur/${path}`);
      await checkLayout(owner.page, path || 'inicio');
    }
    for (const list of ['ordenes', 'clientes', 'equipos']) {
      await owner.page.goto(`/climasur/${list}`);
      // En pantalla angosta la tabla de escritorio está oculta: el primero que se ve.
      await owner.page.locator(`main a[href*="/climasur/${list}/0"]:visible`).first().click();
      await expect(owner.page).toHaveURL(new RegExp(`/${list}/0`));
      await checkLayout(owner.page, `ficha de ${list}`);
    }
    await owner.context.close();

    const technician = await signIn(browser, PEOPLE.technician, { viewport });
    await checkLayout(technician.page, 'mis visitas');
    await technician.page.locator('a[href*="/climasur/visitas/0"]:not([href$="/trabajo"]):visible').first().click();
    await expect(technician.page).toHaveURL(/\/visitas\/0/);
    await checkLayout(technician.page, 'ficha de la visita');
    await technician.page.goto('/climasur');
    await technician.page.getByRole('link', { name: 'Seguir con la visita' }).first().click();
    await expect(technician.page.getByRole('heading', { name: 'Pasos' })).toBeVisible();
    await checkLayout(technician.page, 'trabajo');
    await technician.context.close();
  });
}

test('con teclado y lector de pantalla: título, foco y aviso al cambiar de pantalla', async ({ browser }) => {
  const { context, page } = await signIn(browser, PEOPLE.owner);
  await page.goto('/climasur/ordenes');
  await expect(page).toHaveTitle('Órdenes · ClimaSur Servicios');
  const main = page.getByRole('main');

  // Lo primero del recorrido con Tab permite saltear el menú.
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Ir al contenido' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  expect.soft(await a11yViolations(page), 'Ir al contenido').toEqual([]);
  await page.keyboard.press('Enter');
  await expect(main).toBeFocused();
  await expect(page).toHaveURL(/\/climasur\/ordenes$/);

  await page.getByRole('navigation', { name: 'Secciones' }).getByRole('link', { name: 'Clientes' }).press('Enter');
  await expect(page).toHaveTitle('Clientes · ClimaSur Servicios');
  await expect(main).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: /^Clientes$/ })).toBeAttached();

  // Buscar cambia la dirección, pero no saca a la persona del campo.
  const search = page.getByRole('searchbox').or(page.getByRole('textbox')).first();
  await search.fill('riva');
  await expect(page).toHaveURL(/\?/);
  await expect(search).toBeFocused();

  await context.close();
});
