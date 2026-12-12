import {
  formatWorkOrderNumber,
  orderNumberFromTerm,
} from './work-order-number.js';

describe('número de orden', () => {
  it('se muestra con al menos cuatro dígitos', () => {
    expect(formatWorkOrderNumber(42)).toBe('#0042');
    expect(formatWorkOrderNumber(12345)).toBe('#12345');
  });

  it.each([
    ['42', 42],
    ['#42', 42],
    ['#0042', 42],
  ])('reconoce «%s» en una búsqueda', (term, expected) => {
    expect(orderNumberFromTerm(term)).toBe(expected);
  });

  it.each(['perez', '4b', '#', '0', '9999999999', '12345678901'])(
    'ignora «%s»',
    (term) => {
      expect(orderNumberFromTerm(term)).toBeNull();
    },
  );
});
