import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  API,
  apiErrorCode,
  apiFieldErrors,
  type InvitationPreview,
  ROLE_LABEL,
} from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { initials, ThemeService } from '../../core/theme/theme.service';
import { CicloLogo } from '../../shared/ui/ciclo-logo';
import { Icon } from '../../shared/ui/icon';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Por qué no se puede usar el enlace. */
type Problem = 'invalid' | 'expired' | 'revoked' | 'used' | 'suspended' | 'network' | 'locked';

/** Cómo se acepta, según la cuenta y la sesión (ADR-006). */
type Mode = 'signedIn' | 'otherSession' | 'password' | 'newAccount';

const GONE: Record<string, Problem> = {
  INVITATION_NOT_FOUND: 'invalid',
  INVITATION_EXPIRED: 'expired',
  INVITATION_REVOKED: 'revoked',
  INVITATION_ACCEPTED: 'used',
  TENANT_SUSPENDED: 'suspended',
};

/**
 * Aceptar una invitación (`/invitacion#token`, ADR-006). Pantalla pública y
 * mobile-first: la persona suele abrir el enlace desde WhatsApp. El token va
 * en el fragmento (no llega a ningún servidor) y se manda a la API en el body.
 */
@Component({
  selector: 'ciclo-invitation-page',
  imports: [RouterLink, CicloLogo, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './invitation.page.html',
})
export class InvitationPage {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly theme = inject(ThemeService);

  private readonly token = (this.router.parseUrl(this.router.url).fragment ?? '').trim();

  protected readonly state = signal<'loading' | 'ready' | 'problem'>('loading');
  protected readonly problem = signal<Problem | null>(null);
  protected readonly preview = signal<InvitationPreview | null>(null);
  protected readonly signedOut = signal(false);

  protected readonly displayName = signal('');
  protected readonly password = signal('');
  protected readonly showPassword = signal(false);
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  /** Error del envío que no es de un campo. */
  protected readonly submitError = signal<'network' | 'locked' | 'alreadyMember' | null>(null);
  protected readonly serverErrors = signal<Partial<Record<'displayName' | 'password', string>>>({});

  protected readonly me = this.session.me;

  protected readonly mode = computed<Mode | null>(() => {
    const p = this.preview();
    if (!p) return null;
    if (p.signedInAsInvitee && !this.signedOut()) return 'signedIn';
    const me = this.me();
    if (me && !this.signedOut() && me.user.email !== p.email) return 'otherSession';
    return p.accountExists ? 'password' : 'newAccount';
  });

  protected readonly roleLabel = computed(() => {
    const p = this.preview();
    return p ? ROLE_LABEL[p.role].toLowerCase() : '';
  });
  protected readonly tenantInitials = computed(() => initials(this.preview()?.tenant.name ?? ''));

  protected readonly nameError = computed(() => {
    if (this.serverErrors().displayName) return this.serverErrors().displayName!;
    if (!this.submitted() || this.mode() !== 'newAccount') return null;
    const name = this.displayName().trim();
    if (!name) return 'Ingresá tu nombre y apellido.';
    if (name.length > 120) return 'Usá hasta 120 caracteres.';
    return null;
  });

  protected readonly passwordError = computed(() => {
    if (this.serverErrors().password) return this.serverErrors().password!;
    if (!this.submitted()) return null;
    const value = this.password();
    if (this.mode() === 'password') return value ? null : 'Ingresá tu contraseña.';
    if (this.mode() !== 'newAccount') return null;
    if (!value) return 'Elegí una contraseña.';
    if (value.length < 10 || value.length > 128) return 'Usá entre 10 y 128 caracteres.';
    return null;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.theme.reset());
    void this.load();
  }

  protected async load(): Promise<void> {
    if (!TOKEN_PATTERN.test(this.token)) return this.fail('invalid');
    this.state.set('loading');
    try {
      const [preview] = await Promise.all([
        firstValueFrom(
          this.http.post<InvitationPreview>(`${API}/invitations/preview`, { token: this.token }),
        ),
        this.session.ensureLoaded().catch(() => null),
      ]);
      this.preview.set(preview);
      this.theme.apply(preview.tenant.primaryColor, preview.tenant.primaryContrastColor);
      this.state.set('ready');
    } catch (error) {
      this.fail(problemOf(error));
    }
  }

  protected onName(value: string): void {
    this.displayName.set(value);
    this.serverErrors.update((errors) => ({ ...errors, displayName: undefined }));
  }

  protected onPassword(value: string): void {
    this.password.set(value);
    this.serverErrors.update((errors) => ({ ...errors, password: undefined }));
  }

  /** Cierra la sesión de otra cuenta para seguir con la invitación. */
  protected async signOut(): Promise<void> {
    await this.session.logout().catch(() => undefined);
    this.signedOut.set(true);
  }

  protected async accept(): Promise<void> {
    const mode = this.mode();
    if (!mode || mode === 'otherSession' || this.saving()) return;
    this.submitted.set(true);
    this.submitError.set(null);
    if (this.nameError() || this.passwordError()) {
      setTimeout(() =>
        document.getElementById(this.nameError() ? 'inv-name' : 'inv-pass')?.focus(),
      );
      return;
    }

    this.saving.set(true);
    try {
      const accepted = await this.session.acceptInvitation({
        token: this.token,
        ...(mode === 'newAccount' ? { displayName: this.displayName().trim() } : {}),
        ...(mode === 'signedIn' ? {} : { password: this.password() }),
      });
      await this.router.navigateByUrl(`/${accepted.slug}`);
    } catch (error) {
      this.handleError(error);
    } finally {
      this.saving.set(false);
    }
  }

  private handleError(error: unknown): void {
    const code = apiErrorCode(error);
    if (code === 'INVALID_CREDENTIALS') {
      this.serverErrors.set({ password: 'La contraseña no es correcta.' });
    } else if (code === 'VALIDATION_ERROR') {
      const fields = apiFieldErrors(error);
      this.serverErrors.set({
        ...(fields['displayName'] ? { displayName: 'Revisá tu nombre.' } : {}),
        ...(fields['password'] ? { password: 'Usá entre 10 y 128 caracteres.' } : {}),
      });
    } else if (code === 'ALREADY_MEMBER') {
      this.submitError.set('alreadyMember');
      return;
    } else if (code && code in GONE) {
      return this.fail(GONE[code]!);
    } else {
      this.submitError.set(
        error instanceof HttpErrorResponse && error.status === 429 ? 'locked' : 'network',
      );
      return;
    }
    setTimeout(() =>
      document.getElementById(this.serverErrors().displayName ? 'inv-name' : 'inv-pass')?.focus(),
    );
  }

  private fail(problem: Problem): void {
    this.problem.set(problem);
    this.state.set('problem');
  }
}

function problemOf(error: unknown): Problem {
  const code = apiErrorCode(error);
  if (code && code in GONE) return GONE[code]!;
  if (error instanceof HttpErrorResponse && error.status === 429) return 'locked';
  return 'network';
}
