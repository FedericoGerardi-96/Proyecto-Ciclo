/** Color en formato #RRGGBB (mismo formato que valida la API y la base). */
export const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

/** Mínimo WCAG 2.2 AA para texto normal. */
export const MIN_TEXT_CONTRAST = 4.5;

/** Luminancia relativa según WCAG 2.x. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Relación de contraste WCAG entre dos colores (1 a 21). */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** Texto (blanco o negro) que más contrasta sobre el color de marca. */
export function contrastTextColor(background: string): '#FFFFFF' | '#000000' {
  return contrastRatio(background, '#FFFFFF') >= contrastRatio(background, '#000000') ? '#FFFFFF' : '#000000';
}
