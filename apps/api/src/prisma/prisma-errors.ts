import { Prisma } from '../generated/prisma/client.js';

/**
 * ¿El error es una violación de unicidad (P2002)? Si se indica `field`, además
 * verifica que involucre esa columna. Con driver adapters, Prisma 7 informa la
 * restricción en `meta` con formas distintas según el adaptador, por eso se
 * busca el nombre de campo en todo `meta`.
 */
export function isUniqueViolation(error: unknown, field?: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  if (!field) {
    return true;
  }
  return JSON.stringify(error.meta ?? {}).includes(field);
}

/** ¿El error es "registro no encontrado" (P2025), p. ej. un `update` sin fila que coincida? */
export function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
}
