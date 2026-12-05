import { DOCUMENT, Injectable, inject } from '@angular/core';
import { brandInkColor, contrastRatio, contrastTextColor, HEX_COLOR_PATTERN, MIN_TEXT_CONTRAST } from './brand-color';

/** Marca neutra de Ciclo (login, registro, selector de empresa). */
export const CICLO_BRAND = { primary: '#252B33', contrast: '#FFFFFF' } as const;

export interface Brand {
  primary: string;
  contrast: string;
}

/**
 * Aplica la marca de la empresa activa (marca blanca, especificación §3.3).
 *
 * Solo escribe variables CSS (`--brand`, `--brand-contrast`, `--brand-ink`)
 * con colores validados: nunca CSS arbitrario. `--brand-ink` es la variante
 * para texto sobre fondos claros (los colores claros se oscurecen). Si el color no es #RRGGBB o el par no llega
 * al contraste mínimo, se usa la marca neutra (los componentes nunca quedan
 * ilegibles aunque la API devolviera un valor inesperado).
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly root = inject(DOCUMENT).documentElement;

  apply(primary: string, contrast?: string): Brand {
    const brand = safeBrand(primary, contrast);
    this.root.style.setProperty('--brand', brand.primary);
    this.root.style.setProperty('--brand-contrast', brand.contrast);
    this.root.style.setProperty('--brand-ink', brandInkColor(brand.primary));
    return brand;
  }

  reset(): void {
    this.root.style.removeProperty('--brand');
    this.root.style.removeProperty('--brand-contrast');
    this.root.style.removeProperty('--brand-ink');
  }
}

/** Devuelve un par primario/texto seguro, o la marca neutra. */
export function safeBrand(primary: string, contrast?: string): Brand {
  if (!HEX_COLOR_PATTERN.test(primary)) {
    return { ...CICLO_BRAND };
  }
  const text = contrast && HEX_COLOR_PATTERN.test(contrast) ? contrast : contrastTextColor(primary);
  if (contrastRatio(primary, text) < MIN_TEXT_CONTRAST) {
    // El texto indicado no alcanza: se elige el que mejor contrasta (siempre ≥ 4.5:1).
    return { primary: primary.toUpperCase(), contrast: contrastTextColor(primary) };
  }
  return { primary: primary.toUpperCase(), contrast: text.toUpperCase() };
}

/** Iniciales para el logo provisorio (máximo dos letras). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0]!, words[1]!] : [words[0] ?? ''];
  return letters
    .map((w) => w.charAt(0))
    .join('')
    .toUpperCase()
    .slice(0, 2);
}
