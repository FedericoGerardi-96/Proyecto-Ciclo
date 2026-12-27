import { Injectable } from '@angular/core';

/** Mismo límite que la API. */
const MAX_BYTES = 512 * 1024;
/** Alcanza para el encabezado y para imprimir; la API acepta hasta 1024. */
const MAX_SIDE = 512;

/** El archivo elegido no se puede abrir como imagen. */
export class UnreadableImageError extends Error {}

/**
 * Prepara la imagen elegida para subirla: la achica y la vuelve a codificar en
 * el navegador. Así sirve una foto grande del celular, y no viajan los datos
 * que la cámara le agrega (como la ubicación).
 */
@Injectable({ providedIn: 'root' })
export class LogoFileService {
  async prepare(file: Blob): Promise<Blob> {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new UnreadableImageError();
    }
    try {
      const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d')!;
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      const png = await encode(canvas, 'image/png');
      if (png.size <= MAX_BYTES) return png;
      // Una foto pesa mucho en PNG: va en JPEG, que no tiene transparencia (fondo blanco).
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = '#FFFFFF';
      context.fillRect(0, 0, canvas.width, canvas.height);
      return await encode(canvas, 'image/jpeg', 0.85);
    } finally {
      bitmap.close();
    }
  }
}

function encode(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new UnreadableImageError())), type, quality);
  });
}
