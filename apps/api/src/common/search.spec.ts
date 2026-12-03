import { normalizeSearch, SEARCH_MAX_TERMS, searchTerms } from './search.js';

describe('normalizeSearch', () => {
  it('quita acentos, diéresis y la tilde de la ñ, y pasa a minúsculas', () => {
    expect(normalizeSearch('Benítez ÁLVAREZ Güemes Muñoz Ñandú')).toBe('benitez alvarez guemes munoz nandu');
  });

  it('deja intactos dígitos y signos', () => {
    expect(normalizeSearch('Av. Cabildo 2150 4° B')).toBe('av. cabildo 2150 4° b');
  });
});

describe('searchTerms', () => {
  it('sin texto no hay términos', () => {
    expect(searchTerms(undefined)).toEqual([]);
    expect(searchTerms('   ')).toEqual([]);
  });

  it('separa por espacios, normaliza y no repite', () => {
    expect(searchTerms('  Carrier   avellaneda CARRIER ')).toEqual(['carrier', 'avellaneda']);
  });

  it('limita la cantidad de palabras', () => {
    expect(searchTerms('a b c d e f g')).toHaveLength(SEARCH_MAX_TERMS);
  });

  it('escapa los comodines de LIKE', () => {
    expect(searchTerms('100% ab_c a\\b')).toEqual(['100\\%', 'ab\\_c', 'a\\\\b']);
  });
});
