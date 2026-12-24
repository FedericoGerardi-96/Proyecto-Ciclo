import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { apiErrorCode } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { CicloLogo } from '../../shared/ui/ciclo-logo';
import { Icon } from '../../shared/ui/icon';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Elegir una contraseña nueva con el enlace del email (`/contrasena#token`,
 * ADR-007). El token va en el fragmento y se manda a la API en el body. Al
 * terminar hay que ingresar de nuevo: la API cierra todas las sesiones.
 */
@Component({
  selector: 'ciclo-reset-password-page',
  imports: [RouterLink, CicloLogo, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reset-password.page.html',
})
export class ResetPasswordPage {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly token = (this.router.parseUrl(this.router.url).fragment ?? '').trim();

  protected readonly linkInvalid = signal(!TOKEN_PATTERN.test(this.token));
  protected readonly password = signal('');
  protected readonly showPassword = signal(false);
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<'network' | 'locked' | null>(null);

  protected readonly passwordError = computed(() => {
    if (!this.submitted()) return null;
    const { length } = this.password();
    if (!length) return 'Elegí una contraseña.';
    return length < 10 || length > 128 ? 'Usá entre 10 y 128 caracteres.' : null;
  });

  protected async submit(): Promise<void> {
    if (this.saving()) return;
    this.submitted.set(true);
    this.error.set(null);
    if (this.passwordError()) {
      document.getElementById('reset-pass')?.focus();
      return;
    }

    this.saving.set(true);
    try {
      await this.session.resetPassword(this.token, this.password());
      // Reemplaza la entrada del historial: el enlace usado no queda para «Atrás».
      await this.router.navigate(['/login'], {
        queryParams: { motivo: 'contrasena' },
        replaceUrl: true,
      });
    } catch (error) {
      if (apiErrorCode(error) === 'RESET_LINK_INVALID') this.linkInvalid.set(true);
      else {
        this.error.set(
          error instanceof HttpErrorResponse && error.status === 429 ? 'locked' : 'network',
        );
      }
    } finally {
      this.saving.set(false);
    }
  }
}
