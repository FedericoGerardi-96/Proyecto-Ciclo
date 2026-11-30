import { type CanActivate, type ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AppConfig } from '../../config/app-config.service.js';
import { IS_PUBLIC_KEY } from './auth.decorators.js';
import { sessionCookieName } from './session-policy.js';
import { SessionsService } from './sessions.service.js';

/** Guard global: toda ruta exige una sesión válida salvo las marcadas con @Public(). */
@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const req = context.switchToHttp().getRequest<Request>();
    const token = readSessionCookie(req, this.config.isProduction);
    const session = await this.sessions.validate(token);
    if (!session) {
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Necesitás iniciar sesión',
      });
    }

    req.session = session;
    return true;
  }
}

export function readSessionCookie(req: Request, isProduction: boolean): string | undefined {
  const value: unknown = req.cookies?.[sessionCookieName(isProduction)];
  return typeof value === 'string' ? value : undefined;
}
