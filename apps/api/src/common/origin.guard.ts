import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { AppConfig } from '../config/app-config.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Defensa CSRF complementaria a SameSite=Lax (ADR-003): en métodos que modifican
 * datos, si el navegador informa un `Origin`, debe estar en la lista permitida.
 * Sin `Origin` (clientes no navegador) no hay riesgo de CSRF y se deja pasar.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) {
      return true;
    }

    const origin = req.header('origin');
    if (origin === undefined || this.config.corsOrigins.includes(origin)) {
      return true;
    }

    throw new ForbiddenException({
      code: 'FORBIDDEN_ORIGIN',
      message: 'Origen no permitido',
    });
  }
}
