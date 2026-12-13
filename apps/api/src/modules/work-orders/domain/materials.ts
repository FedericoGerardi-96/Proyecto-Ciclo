/**
 * Materiales usados en una visita: texto simple, sin stock ni precios (plan
 * del Hito 3, §4). En la base van como una línea por material,
 * «cantidad · descripción»; la API los expone como lista.
 */
export interface MaterialLine {
  /** Texto libre: «2», «1,5 m», «medio kg». */
  quantity: string;
  description: string;
}

export const MATERIAL_SEPARATOR = ' · ';
export const MATERIALS_MAX_LINES = 30;
/** Igual que el CHECK de `work_orders.materials`. */
export const MATERIALS_MAX_LENGTH = 2000;

/** Texto para la base; `null` si no hay materiales. */
export function formatMaterials(lines: readonly MaterialLine[]): string | null {
  if (lines.length === 0) return null;
  return lines
    .map((line) => `${line.quantity}${MATERIAL_SEPARATOR}${line.description}`)
    .join('\n');
}

/**
 * Lista a partir del texto guardado. La cantidad no puede contener el
 * separador, así que se corta en el primero. Una línea sin separador (cargada a
 * mano) queda como descripción sin cantidad.
 */
export function parseMaterials(text: string | null): MaterialLine[] {
  if (!text) return [];
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const at = line.indexOf(MATERIAL_SEPARATOR);
      return at === -1
        ? { quantity: '', description: line }
        : {
            quantity: line.slice(0, at).trim(),
            description: line.slice(at + MATERIAL_SEPARATOR.length).trim(),
          };
    });
}
