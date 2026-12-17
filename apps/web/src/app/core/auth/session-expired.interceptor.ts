import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { API } from '../api/api';
import { SessionService } from './session.service';

/** Rutas cuyo 401 es una respuesta esperada, no una sesión vencida. */
const EXPECTED_401 = [`${API}/auth/login`, `${API}/me`, `${API}/invitations/accept`];

/**
 * Si la API responde 401 con una sesión que creíamos vigente (venció por
 * inactividad o se revocó), vuelve al login avisando por qué.
 */
export const sessionExpiredInterceptor: HttpInterceptorFn = (req, next) => {
  const session = inject(SessionService);
  const router = inject(Router);
  return next(req).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        !EXPECTED_401.includes(req.url) &&
        session.me()
      ) {
        session.expire();
        void router.navigate(['/login'], { queryParams: { motivo: 'vencida' } });
      }
      return throwError(() => error);
    }),
  );
};
