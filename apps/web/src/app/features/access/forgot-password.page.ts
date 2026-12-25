import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { SessionService } from '../../core/auth/session.service';
import { CicloLogo } from '../../shared/ui/ciclo-logo';
import { Icon } from '../../shared/ui/icon';

/**
 * Pedir el enlace para recuperar la contraseña (`/recuperar`, ADR-007). El
 * mensaje final es el mismo exista o no la cuenta: no revela quién usa Ciclo.
 */
@Component({
  selector: 'ciclo-forgot-password-page',
  imports: [ReactiveFormsModule, RouterLink, CicloLogo, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './forgot-password.page.html',
})
export class ForgotPasswordPage {
  private readonly session = inject(SessionService);

  protected readonly email = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.email],
  });
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly sentTo = signal<string | null>(null);
  protected readonly error = signal<'network' | 'locked' | 'unavailable' | null>(null);

  constructor() {
    // Desde el login llega lo que ya se había escrito.
    const email: unknown = inject(Router).currentNavigation()?.extras.state?.['email'];
    if (typeof email === 'string') this.email.setValue(email);
  }

  protected async submit(): Promise<void> {
    if (this.saving()) return;
    this.submitted.set(true);
    this.error.set(null);
    if (this.email.invalid) {
      document.getElementById('forgot-email')?.focus();
      return;
    }

    this.saving.set(true);
    const email = this.email.value.trim();
    try {
      await this.session.requestPasswordReset(email);
      this.sentTo.set(email);
      setTimeout(() => document.getElementById('forgot-t')?.focus());
    } catch (error) {
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      this.error.set(status === 429 ? 'locked' : status === 503 ? 'unavailable' : 'network');
    } finally {
      this.saving.set(false);
    }
  }

  protected again(): void {
    this.sentTo.set(null);
    this.submitted.set(false);
  }
}
