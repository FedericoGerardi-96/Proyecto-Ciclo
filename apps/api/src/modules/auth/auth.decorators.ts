import { createParamDecorator, type ExecutionContext, SetMetadata, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { ValidSession } from './sessions.service.js';

export const IS_PUBLIC_KEY = 'ciclo:isPublic';
export const AUTH_RATE_LIMIT_KEY = 'ciclo:authRateLimit';

/**
 * Marca una ruta como accesible sin sesión. Todo lo demás exige sesión
 * (deny-by-default): olvidarse del decorador nunca expone una ruta.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Aplica el límite estricto de intentos de autenticación (por IP). */
export const AuthRateLimit = () => SetMetadata(AUTH_RATE_LIMIT_KEY, true);

/** Inyecta la sesión validada por `SessionAuthGuard`. */
export const CurrentSession = createParamDecorator((_: unknown, ctx: ExecutionContext): ValidSession => {
  const req = ctx.switchToHttp().getRequest<Request>();
  if (!req.session) {
    // Solo ocurre si se usa en una ruta @Public(): error de programación.
    throw new UnauthorizedException();
  }
  return req.session;
});

declare global {
  // oxlint-disable-next-line typescript/no-namespace -- forma oficial de extender Request en @types/express
  namespace Express {
    interface Request {
      /** Sesión autenticada (la asigna `SessionAuthGuard`). */
      session?: ValidSession;
    }
  }
}
