/** Tamaño máximo del archivo (mismo límite que el CHECK de `tenant_logos`). */
export const LOGO_MAX_BYTES = 512 * 1024;
/** Lado máximo en píxeles: una imagen chica en bytes puede ocupar cientos de MB al abrirse. */
export const LOGO_MAX_SIDE = 1024;
/** Sin SVG: puede traer scripts. */
export const LOGO_CONTENT_TYPES = ['image/png', 'image/jpeg'] as const;

export interface LogoImage {
  contentType: (typeof LOGO_CONTENT_TYPES)[number];
  width: number;
  height: number;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Reconoce el formato y las medidas por el contenido, sin confiar en el
 * `Content-Type` del cliente. Devuelve null si no es un PNG o JPEG.
 */
export function readLogoImage(bytes: Buffer): LogoImage | null {
  const image = readPng(bytes) ?? readJpeg(bytes);
  return image && image.width > 0 && image.height > 0 ? image : null;
}

function readPng(bytes: Buffer): LogoImage | null {
  // Firma (8), largo del bloque (4), «IHDR» (4), ancho (4) y alto (4).
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (bytes.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { contentType: 'image/png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function readJpeg(bytes: Buffer): LogoImage | null {
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8) return null;
  let offset = 2;
  while (offset + 9 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1]!;
    if (marker === 0xff) {
      offset += 1; // relleno entre segmentos
      continue;
    }
    // SOF0 a SOF15 llevan las medidas; C4, C8 y CC comparten el rango pero son otra cosa.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return {
        contentType: 'image/jpeg',
        height: bytes.readUInt16BE(offset + 5),
        width: bytes.readUInt16BE(offset + 7),
      };
    }
    const length = bytes.readUInt16BE(offset + 2);
    if (length < 2) return null;
    offset += 2 + length;
  }
  return null;
}
