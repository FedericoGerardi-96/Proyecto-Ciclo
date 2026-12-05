import { TestBed } from '@angular/core/testing';
import { brandInkColor, contrastRatio, mixColors } from './brand-color';
import { CICLO_BRAND, initials, safeBrand, ThemeService } from './theme.service';

describe('marca blanca', () => {
  describe('safeBrand', () => {
    it('acepta el color de la empresa con su texto', () => {
      expect(safeBrand('#0e7490', '#ffffff')).toEqual({ primary: '#0E7490', contrast: '#FFFFFF' });
    });

    it('usa la marca neutra si el color no es #RRGGBB (nunca CSS arbitrario)', () => {
      for (const value of ['red', '#FFF', 'url(javascript:alert(1))', '#0E7490; background: red', '']) {
        expect(safeBrand(value, '#FFFFFF')).toEqual(CICLO_BRAND);
      }
    });

    it('corrige un texto que no llega al contraste mínimo', () => {
      // Blanco sobre amarillo claro es ilegible: debe pasar a negro.
      const brand = safeBrand('#FDE68A', '#FFFFFF');
      expect(brand.contrast).toBe('#000000');
      expect(contrastRatio(brand.primary, brand.contrast)).toBeGreaterThanOrEqual(4.5);
    });

    it('calcula el texto si no viene', () => {
      expect(safeBrand('#B45309').contrast).toBe('#FFFFFF');
    });
  });

  describe('ThemeService', () => {
    it('aplica y quita las variables de marca', () => {
      const theme = TestBed.inject(ThemeService);
      const root = document.documentElement.style;

      theme.apply('#B45309', '#FFFFFF');
      expect(root.getPropertyValue('--brand')).toBe('#B45309');
      expect(root.getPropertyValue('--brand-contrast')).toBe('#FFFFFF');

      theme.reset();
      expect(root.getPropertyValue('--brand')).toBe('');
      expect(root.getPropertyValue('--brand-ink')).toBe('');
    });
  });

  describe('brandInkColor', () => {
    it('deja igual un color que ya contrasta como texto', () => {
      expect(brandInkColor('#0E7490')).toBe('#0E7490');
    });

    it('oscurece un color claro hasta 4.5:1 sobre el fondo suave de marca', () => {
      for (const color of ['#FACC15', '#FDE68A', '#22D3EE', '#FFFFFF']) {
        const ink = brandInkColor(color);
        expect(contrastRatio(ink, mixColors(color, '#FFFFFF', 0.9))).toBeGreaterThanOrEqual(4.5);
      }
    });
  });

  it('arma iniciales de hasta dos letras', () => {
    expect(initials('ClimaSur Servicios')).toBe('CS');
    expect(initials('Frío Norte Climatización')).toBe('FN');
    expect(initials('  tecnofix ')).toBe('T');
  });
});
