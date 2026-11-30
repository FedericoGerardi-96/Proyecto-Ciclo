import { contrastRatio, contrastTextColor, relativeLuminance } from './brand-color.js';

/** Todos los colores #RGB con paso 17 por canal (4096 combinaciones). */
function sampleColors(): string[] {
  const steps = Array.from({ length: 16 }, (_, i) => (i * 17).toString(16).padStart(2, '0'));
  return steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`)));
}

describe('brand-color', () => {
  it('calcula la luminancia de los extremos', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 10);
  });

  it('coincide con valores de referencia de WCAG', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
    expect(contrastRatio('#FFFFFF', '#777777')).toBeCloseTo(4.48, 2);
  });

  it('elige texto blanco sobre colores oscuros y negro sobre claros', () => {
    expect(contrastTextColor('#0F766E')).toBe('#FFFFFF');
    expect(contrastTextColor('#1E3A8A')).toBe('#FFFFFF');
    expect(contrastTextColor('#FFEB3B')).toBe('#000000');
    expect(contrastTextColor('#ffffff')).toBe('#000000');
  });

  it('para cualquier color, el texto elegido cumple WCAG AA (≥ 4.5:1)', () => {
    for (const color of sampleColors()) {
      expect(contrastRatio(color, contrastTextColor(color))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('rechaza formatos inválidos', () => {
    expect(() => contrastTextColor('red')).toThrow();
    expect(() => contrastTextColor('#FFF')).toThrow();
  });
});
