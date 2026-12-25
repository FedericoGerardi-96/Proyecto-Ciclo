import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { type AcceptedInvitation, API, type Me, type Registration } from '../api/api';

/**
 * Sesión del usuario. La autenticación vive en una cookie HttpOnly (ADR-003):
 * el frontend nunca ve el token, solo sabe quién es consultando `/me`.
 *
 * `me()`: `undefined` = todavía no se consultó; `null` = sin sesión.
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly state = signal<Me | null | undefined>(undefined);
  private loading: Promise<Me | null> | undefined;

  readonly me = this.state.asReadonly();
  readonly activeMemberships = computed(
    () => this.state()?.memberships.filter((m) => m.tenant.status === 'ACTIVE') ?? [],
  );

  /** Consulta `/me` una sola vez (las llamadas concurrentes comparten la misma). */
  ensureLoaded(): Promise<Me | null> {
    const current = this.state();
    if (current !== undefined) return Promise.resolve(current);
    this.loading ??= firstValueFrom(this.http.get<Me>(`${API}/me`))
      .then((me) => me as Me | null)
      .catch((error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 401) return null;
        throw error;
      })
      .then((me) => {
        this.state.set(me);
        return me;
      })
      .finally(() => (this.loading = undefined));
    return this.loading;
  }

  async login(email: string, password: string): Promise<Me> {
    const me = await firstValueFrom(this.http.post<Me>(`${API}/auth/login`, { email, password }));
    this.state.set(me);
    return me;
  }

  /** Registra la empresa y su propietario; la API deja la sesión iniciada. */
  async register(data: Registration): Promise<Me> {
    const me = await firstValueFrom(this.http.post<Me>(`${API}/auth/register`, data));
    this.state.set(me);
    return me;
  }

  /**
   * Acepta una invitación (ADR-006). La API inicia una sesión nueva salvo que
   * la actual ya sea la de la cuenta invitada.
   */
  async acceptInvitation(body: { token: string; displayName?: string; password?: string }): Promise<AcceptedInvitation> {
    const accepted = await firstValueFrom(this.http.post<AcceptedInvitation>(`${API}/invitations/accept`, body));
    const { slug: _slug, ...me } = accepted;
    this.state.set(me);
    return accepted;
  }

  /** Pide el enlace para recuperar la contraseña (ADR-007). La API responde igual exista o no la cuenta. */
  async requestPasswordReset(email: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${API}/auth/password/forgot`, { email }));
  }

  /** Cambia la contraseña con el enlace. La API cierra todas las sesiones, también la de este navegador. */
  async resetPassword(token: string, password: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${API}/auth/password/reset`, { token, password }));
    this.state.set(null);
  }

  /** Vuelve a consultar `/me` (p. ej. después de cambiar el nombre o el color de la empresa). */
  async refresh(): Promise<void> {
    this.state.set(await firstValueFrom(this.http.get<Me>(`${API}/me`)));
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(this.http.post<void>(`${API}/auth/logout`, {}));
    } finally {
      this.state.set(null);
    }
  }

  /** La API respondió 401 con una sesión que creíamos vigente. */
  expire(): void {
    this.state.set(null);
  }

  /** Adónde ir después de iniciar sesión: directo a la empresa si hay una sola. */
  homeUrl(me: Me): string {
    const active = me.memberships.filter((m) => m.tenant.status === 'ACTIVE');
    return active.length === 1 && me.memberships.length === 1 ? `/${active[0]!.tenant.slug}` : '/';
  }
}
