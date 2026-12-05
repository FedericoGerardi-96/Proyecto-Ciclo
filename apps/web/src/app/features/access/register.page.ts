import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { apiErrorCode, apiFieldErrors } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { CicloLogo } from '../../shared/ui/ciclo-logo';
import { Icon } from '../../shared/ui/icon';

/** Mismo formato que exige la API (3 a 40 caracteres, sin guion al inicio, al final ni repetido). */
const SLUG_PATTERN = /^(?!.*--)[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const SLUG_MAX = 40;

type Field = 'companyName' | 'slug' | 'ownerName' | 'email' | 'password';

const FIELD_LABEL: Record<Field, string> = {
  companyName: 'Nombre de la empresa',
  slug: 'Identificador corto',
  ownerName: 'Tu nombre y apellido',
  email: 'Email',
  password: 'Contraseña',
};

/** «ClimaSur Servicios» → «climasur-servicios». */
export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/, '');
}

/** Alternativas para un identificador que ya está en uso. */
export function slugSuggestions(slug: string, companyName: string): string[] {
  const fromName = slugify(companyName);
  const base = slug.slice(0, SLUG_MAX - 3).replace(/-+$/, '');
  const candidates = [fromName, `${base}-ar`, `${base}-hvac`, `${base}-2`];
  return [...new Set(candidates)].filter((s) => s !== slug && SLUG_PATTERN.test(s)).slice(0, 2);
}

/**
 * Registrar mi empresa (artboards AccesoDeskRegistro / AccesoMovilRegistro):
 * crea la empresa y su propietario, y deja la sesión iniciada.
 */
@Component({
  selector: 'ciclo-register-page',
  imports: [ReactiveFormsModule, RouterLink, CicloLogo, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register.page.html',
})
export class RegisterPage {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  protected readonly form = inject(NonNullableFormBuilder).group({
    companyName: ['', [Validators.required, Validators.maxLength(120)]],
    slug: ['', [Validators.required, Validators.pattern(SLUG_PATTERN)]],
    ownerName: ['', [Validators.required, Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    password: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(128)]],
  });
  /** Cambia con cada valor o estado del formulario (incluye `setErrors` con errores de la API). */
  private readonly values = toSignal(this.form.events.pipe(map(() => this.form.getRawValue())), {
    initialValue: this.form.getRawValue(),
  });

  protected readonly submitting = signal(false);
  protected readonly submitted = signal(false);
  protected readonly networkError = signal(false);
  protected readonly showPassword = signal(false);
  /** Identificador y email que la API rechazó por estar en uso. */
  protected readonly takenSlug = signal<string | null>(null);
  protected readonly takenEmail = signal<string | null>(null);
  /** El identificador se completa solo a partir del nombre hasta que la persona lo edita. */
  private slugEdited = false;

  protected readonly suggestions = computed(() => {
    const slug = this.takenSlug();
    return slug ? slugSuggestions(slug, this.values().companyName ?? '') : [];
  });

  protected readonly errors = computed(() => {
    this.values();
    if (!this.submitted()) return [];
    return (Object.keys(FIELD_LABEL) as Field[])
      .filter((f) => this.invalid(f))
      .map((f) => ({ field: f, text: `${FIELD_LABEL[f]}: ${this.summaryText(f)}` }));
  });

  protected invalid(field: Field): boolean {
    this.values();
    return this.submitted() && this.form.controls[field].invalid;
  }

  protected message(field: Field): string {
    const control = this.form.controls[field];
    if (control.hasError('taken')) {
      return field === 'slug' ? 'Ese identificador no está disponible.' : 'Ya existe una cuenta con ese email.';
    }
    if (control.hasError('required')) {
      return {
        companyName: 'Ingresá el nombre de la empresa.',
        slug: 'Ingresá un identificador.',
        ownerName: 'Ingresá tu nombre y apellido.',
        email: 'Ingresá tu email.',
        password: 'Ingresá una contraseña.',
      }[field];
    }
    return {
      companyName: 'Usá hasta 120 caracteres.',
      slug: 'Usá de 3 a 40 minúsculas, números o guiones, sin guion al principio ni al final.',
      ownerName: 'Usá hasta 120 caracteres.',
      email: 'Revisá el email: tiene que tener la forma nombre@dominio.com.',
      password: 'Usá entre 10 y 128 caracteres.',
    }[field];
  }

  private summaryText(field: Field): string {
    const control = this.form.controls[field];
    if (control.hasError('taken')) return field === 'slug' ? 'no está disponible' : 'ya existe una cuenta';
    if (control.hasError('required')) return 'falta completarlo';
    return 'revisá el formato';
  }

  protected onCompanyName(): void {
    if (!this.slugEdited) this.form.controls.slug.setValue(slugify(this.form.controls.companyName.value));
  }

  protected onSlug(event: Event): void {
    this.slugEdited = true;
    const input = event.target as HTMLInputElement;
    const value = input.value.toLowerCase().replace(/\s+/g, '-');
    if (value !== input.value) input.value = value;
    this.form.controls.slug.setValue(value);
  }

  protected useSuggestion(slug: string): void {
    this.slugEdited = true;
    this.takenSlug.set(null);
    this.form.controls.slug.setValue(slug);
  }

  protected focus(field: Field): void {
    document.getElementById(`reg-${field}`)?.focus();
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    this.networkError.set(false);
    if (this.form.invalid) {
      this.focusFirstError();
      return;
    }
    if (this.submitting()) return;

    const value = this.form.getRawValue();
    this.submitting.set(true);
    try {
      const me = await this.session.register({
        companyName: value.companyName.trim(),
        slug: value.slug,
        ownerName: value.ownerName.trim(),
        email: value.email.trim().toLowerCase(),
        password: value.password,
      });
      await this.router.navigateByUrl(this.session.homeUrl(me));
    } catch (error) {
      this.handleError(error, value.slug, value.email.trim());
    } finally {
      this.submitting.set(false);
    }
  }

  private handleError(error: unknown, slug: string, email: string): void {
    const code = apiErrorCode(error);
    if (code === 'SLUG_TAKEN') {
      this.takenSlug.set(slug);
      this.form.controls.slug.setErrors({ taken: true });
    } else if (code === 'EMAIL_TAKEN') {
      this.takenEmail.set(email);
      this.form.controls.email.setErrors({ taken: true });
    } else {
      const fields = Object.keys(apiFieldErrors(error)).filter((f): f is Field => f in FIELD_LABEL);
      if (fields.length === 0) {
        this.networkError.set(true);
        return;
      }
      for (const f of fields) this.form.controls[f].setErrors({ server: true });
    }
    this.focusFirstError();
  }

  private focusFirstError(): void {
    // Tras el próximo render, para que el resumen de errores ya exista.
    setTimeout(() => document.getElementById('reg-errors')?.focus());
  }
}
