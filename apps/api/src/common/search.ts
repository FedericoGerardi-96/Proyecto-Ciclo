/** Largo máximo del texto de búsqueda que acepta la API. */
export const SEARCH_MAX_LENGTH = 100;
/** Palabras que se tienen en cuenta (el resto se ignora). */
export const SEARCH_MAX_TERMS = 5;

/**
 * Normaliza como `app_search_normalize()` en SQL (migración
 * `customers_search`): minúsculas y sin acentos ni diéresis; la ñ queda n.
 * Las columnas `search_text` se generan con esa función, así que ambas deben
 * coincidir para que "benitez" encuentre "Benítez".
 */
export function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();
}

/**
 * Palabras de búsqueda, normalizadas, sin repetir y con los comodines de LIKE
 * escapados (`%`, `_` y `\` se buscan literalmente). Cada palabra debe
 * aparecer en algún campo; el orden no importa.
 */
export function searchTerms(search: string | undefined): string[] {
  if (!search) {
    return [];
  }
  const words = normalizeSearch(search).split(/\s+/).filter(Boolean);
  return [...new Set(words)].slice(0, SEARCH_MAX_TERMS).map((word) => word.replace(/[\\%_]/g, '\\$&'));
}
