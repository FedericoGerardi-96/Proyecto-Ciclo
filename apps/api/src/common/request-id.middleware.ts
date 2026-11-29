import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const REQUEST_ID_HEADER = 'x-request-id';

/** Solo aceptamos IDs entrantes cortos y con caracteres seguros (evita inyección en logs). */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

declare global {
  // oxlint-disable-next-line typescript/no-namespace -- forma oficial de extender Request en @types/express
  namespace Express {
    interface Request {
      /** ID de correlación asignado por `requestIdMiddleware`. */
      requestId: string;
    }
  }
}

/**
 * Asigna un ID de correlación a cada request: reutiliza el de un proxy confiable
 * si es válido o genera uno nuevo, y lo devuelve en la respuesta.
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header(REQUEST_ID_HEADER);
  const requestId = incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
  req.requestId = requestId;
  res.setHeader(REQUEST_ID_HEADER, requestId);
  next();
}
