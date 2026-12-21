import AxeBuilder from '@axe-core/playwright';
import { type Browser, type BrowserContext, expect, type Page } from '@playwright/test';

/**
 * Cuentas de los datos demo (`apps/api/prisma/demo-seed.ts`). Ficticias y
 * solo para la base de pruebas, que se vuelve a sembrar en cada corrida.
 */
export const PEOPLE = {
  owner: 'ana@climasur.example',
  technician: 'diego@climasur.example',
  otherCompany: 'bruno@frionorte.example',
} as const;
const DEMO_PASSWORD = 'ciclo-demo-2026';

/** Celular chico, como el del diseño del técnico. */
export const PHONE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true };

/** Abre una sesión nueva (cookies propias) e ingresa con la cuenta demo. */
export async function signIn(
  browser: Browser,
  email: string,
  options: Parameters<Browser['newContext']>[0] = {},
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
  return { context, page };
}

/**
 * Revisión automática de accesibilidad (axe-core: WCAG 2.1 A y AA, más el tamaño mínimo de los
 * objetivos táctiles de WCAG 2.2) de lo que
 * está en pantalla. Devuelve las fallas en texto para que el error sea legible.
 */
export async function a11yViolations(page: Page, include?: string): Promise<string[]> {
  let builder = new AxeBuilder({ page }).withTags([
    'wcag2a',
    'wcag2aa',
    'wcag21a',
    'wcag21aa',
    'wcag22aa',
  ]);
  // Con una hoja modal abierta, lo de atrás no se puede tocar: se revisa solo la hoja.
  if (include) builder = builder.include(include);
  const result = await builder.analyze();
  return result.violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help} → ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
}
