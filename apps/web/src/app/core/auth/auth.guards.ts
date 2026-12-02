import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { SessionService } from './session.service';

// inject() solo funciona antes del primer `await`: se resuelve todo arriba.

/** Rutas privadas: sin sesión, al login. */
export const authGuard: CanActivateFn = async () => {
  const session = inject(SessionService);
  const router = inject(Router);
  const me = await session.ensureLoaded();
  return me ? true : router.createUrlTree(['/login']);
};

/** Login y registro: con sesión, a su inicio. */
export const guestGuard: CanActivateFn = async () => {
  const session = inject(SessionService);
  const router = inject(Router);
  const me = await session.ensureLoaded();
  return me ? router.parseUrl(session.homeUrl(me)) : true;
};
