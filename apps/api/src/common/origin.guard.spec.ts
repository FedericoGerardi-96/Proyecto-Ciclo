import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import type { AppConfig } from '../config/app-config.service.js';
import { OriginGuard } from './origin.guard.js';

function contextFor(method: string, origin?: string): ExecutionContext {
  const req = { method, header: (name: string) => (name === 'origin' ? origin : undefined) };
  return { switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
}

describe('OriginGuard', () => {
  const guard = new OriginGuard({ corsOrigins: ['http://localhost:4200'] } as AppConfig);

  it('deja pasar métodos seguros desde cualquier origen', () => {
    expect(guard.canActivate(contextFor('GET', 'https://evil.example'))).toBe(true);
  });

  it('deja pasar mutaciones desde un origen permitido o sin Origin', () => {
    expect(guard.canActivate(contextFor('POST', 'http://localhost:4200'))).toBe(true);
    expect(guard.canActivate(contextFor('POST'))).toBe(true);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('bloquea %s desde un origen no permitido', (method) => {
    expect(() => guard.canActivate(contextFor(method, 'https://evil.example'))).toThrow(ForbiddenException);
  });

  it('trata "null" (iframes sandbox, file://) como origen no permitido', () => {
    expect(() => guard.canActivate(contextFor('POST', 'null'))).toThrow(ForbiddenException);
  });
});
