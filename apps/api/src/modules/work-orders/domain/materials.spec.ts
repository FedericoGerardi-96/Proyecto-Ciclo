import { formatMaterials, parseMaterials } from './materials.js';

describe('materiales de una visita', () => {
  it('se guardan como una línea por material y se leen igual', () => {
    const lines = [
      { quantity: '2', description: 'Filtro de aire' },
      { quantity: '1,5 m', description: 'Caño de cobre 1/4 · recocido' },
    ];
    const text = formatMaterials(lines);
    expect(text).toBe(
      '2 · Filtro de aire\n1,5 m · Caño de cobre 1/4 · recocido',
    );
    expect(parseMaterials(text)).toEqual(lines);
  });

  it('sin materiales no guarda nada', () => {
    expect(formatMaterials([])).toBeNull();
    expect(parseMaterials(null)).toEqual([]);
    expect(parseMaterials('')).toEqual([]);
  });

  it('una línea cargada a mano sin cantidad queda como descripción', () => {
    expect(parseMaterials('Cinta aisladora\n\n 1 · Capacitor ')).toEqual([
      { quantity: '', description: 'Cinta aisladora' },
      { quantity: '1', description: 'Capacitor' },
    ]);
  });
});
