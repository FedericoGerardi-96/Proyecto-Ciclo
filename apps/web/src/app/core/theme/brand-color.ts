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

/** Mezcla `hex` con `other` en la proporción `weight` (0 = `hex`, 1 = `other`), como `color-mix` en sRGB. */
export function mixColors(hex: string, other: string, weight: number): string {
  const channel = (c: string, i: number) => parseInt(c.slice(i, i + 2), 16);
  return `#${[1, 3, 5]
    .map((i) => Math.round(channel(hex, i) * (1 - weight) + channel(other, i) * weight))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

/**
 * Variante del color de marca para texto y enlaces sobre fondos claros: el
 * mismo color si ya contrasta, o oscurecido lo justo para llegar a 4.5:1 sobre
 * el fondo suave de marca (10 % del color sobre blanco, el más oscuro donde va).
 */
export function brandInkColor(primary: string): string {
  const subtle = mixColors(primary, '#FFFFFF', 0.9);
  for (let dark = 0; dark <= 1; dark += 0.05) {
    const ink = mixColors(primary, '#000000', dark);
    if (contrastRatio(ink, subtle) >= MIN_TEXT_CONTRAST) return ink;
  }
  return '#000000';
}
