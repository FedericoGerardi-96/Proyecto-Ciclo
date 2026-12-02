/** Color en formato #RRGGBB (mismo formato que el CHECK de `tenant_settings.primary_color`). */
export const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

/** Color de marca por defecto (mismo valor que el default de la columna). */
export const DEFAULT_PRIMARY_COLOR = '#0F766E';

const WHITE = '#FFFFFF';
const BLACK = '#000000';

/** Luminancia relativa según WCAG 2.x. */
export function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Relación de contraste WCAG entre dos colores (1 a 21). */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/**
 * Color de texto para usar sobre el color de marca (botones, encabezados).
 * Elige blanco o negro según cuál contraste más: para cualquier color, el mejor
 * de los dos supera 4.5:1 (WCAG AA texto normal), así que nunca queda ilegible.
 * La variante del color de marca para texto sobre fondo claro (enlaces) la
 * deriva el frontend con su sistema de tokens.
 */
export function contrastTextColor(background: string): typeof WHITE | typeof BLACK {
  if (!HEX_COLOR_PATTERN.test(background)) {
    throw new Error(`Color inválido: ${background}`);
  }
  return contrastRatio(background, WHITE) >= contrastRatio(background, BLACK) ? WHITE : BLACK;
}
