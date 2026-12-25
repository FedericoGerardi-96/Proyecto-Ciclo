import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { apiErrorCode, retryAfterSeconds } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { CicloLogo } from '../../shared/ui/ciclo-logo';

type LoginError = 'credentials' | 'network' | null;

/**
 * Iniciar sesión (diseño "Ciclo · Etapa 1", artboards AccesoDesk y AccesoMovil*).
 * Usa la marca neutra de Ciclo: todavía no se sabe con qué empresa trabaja.
 */
@Component({
  selector: 'ciclo-login-page',
  imports: [ReactiveFormsModule, RouterLink, CicloLogo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.page.html',
})
export class LoginPage {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  /** `?motivo=vencida`: la sesión se cerró por inactividad. `?motivo=contrasena`: recién la cambió. */
  readonly motivo = input<string>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  protected readonly submitting = signal(false);
  protected readonly submitted = signal(false);
  protected readonly error = signal<LoginError>(null);
  protected readonly showPassword = signal(false);
  /** Segundos que faltan para poder reintentar tras demasiados intentos. */
  protected readonly lockedFor = signal(0);

  protected readonly locked = computed(() => this.lockedFor() > 0);
  protected readonly lockedLabel = computed(() => {
    const s = this.lockedFor();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });
  protected readonly expired = computed(() => this.motivo() === 'vencida' && !this.error() && !this.locked());
  protected readonly passwordChanged = computed(
    () => this.motivo() === 'contrasena' && !this.error() && !this.locked(),
  );
  /** Id del mensaje que describe a los campos, para lectores de pantalla. */
  protected readonly describedBy = computed(() => (this.error() || this.locked() ? 'login-error' : null));

  private timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
    // Desde el registro («Ya existe una cuenta con ese email») llega el email en el estado de la navegación.
    const email: unknown = this.router.currentNavigation()?.extras.state?.['email'];
    if (typeof email === 'string') this.form.controls.email.setValue(email);
  }

  protected fieldInvalid(name: 'email' | 'password'): boolean {
    return this.submitted() && this.form.controls[name].invalid;
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.submitting() || this.locked()) return;

    this.submitting.set(true);
    this.error.set(null);
    const { email, password } = this.form.getRawValue();
    try {
      const me = await this.session.login(email.trim(), password);
      await this.router.navigateByUrl(this.session.homeUrl(me));
    } catch (error) {
      this.handleError(error);
    } finally {
      this.submitting.set(false);
    }
  }

  private handleError(error: unknown): void {
    if (error instanceof HttpErrorResponse && error.status === 429) {
      this.lock(retryAfterSeconds(error));
      return;
    }
    if (apiErrorCode(error) === 'INVALID_CREDENTIALS') {
      this.error.set('credentials');
      this.form.controls.password.reset();
      // La contraseña vacía no es un error del usuario: ya lo explica la alerta.
      this.submitted.set(false);
      return;
    }
    this.error.set('network');
  }

  private lock(seconds: number): void {
    clearInterval(this.timer);
    this.lockedFor.set(seconds);
    this.timer = setInterval(() => {
      this.lockedFor.update((s) => Math.max(0, s - 1));
      if (this.lockedFor() === 0) clearInterval(this.timer);
    }, 1000);
  }
}
