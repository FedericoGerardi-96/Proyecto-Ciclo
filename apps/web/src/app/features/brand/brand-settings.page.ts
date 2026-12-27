import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom, map } from 'rxjs';
import { API, apiFieldErrors, type CurrentTenant, type UpdateTenantSettings } from '../../core/api/api';
import { SessionService } from '../../core/auth/session.service';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { TenantLogoService } from '../../core/tenant/tenant-logo.service';
import {
  brandInkColor,
  contrastRatio,
  contrastTextColor,
  HEX_COLOR_PATTERN,
  MIN_TEXT_CONTRAST,
} from '../../core/theme/brand-color';
import { initials } from '../../core/theme/theme.service';
import { Icon, type IconName } from '../../shared/ui/icon';
import { LogoSettings } from './logo-settings';

/** Mismo formato que valida la API para el teléfono de contacto. */
const PHONE_PATTERN = /^[0-9+()\-\s]{6,40}$/;

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface ContrastCheck {
  label: string;
  detail: string;
  ratio: string;
  verdict: string;
  icon: IconName;
  tone: string;
}

function check(label: string, detail: string, ratio: number): ContrastCheck {
  const ok = ratio >= MIN_TEXT_CONTRAST;
  const large = ratio >= 3;
  return {
    label,
    detail,
    ratio: `${ratio.toFixed(1).replace('.', ',')}:1`,
    verdict: ok ? 'Cumple AA' : large ? 'Solo texto grande' : 'No cumple',
    icon: ok ? 'check' : large ? 'warn' : 'alert',
    tone: ok
      ? 'border-success-line bg-success-bg text-success'
      : large
        ? 'border-warning-line bg-warning-bg text-warning'
        : 'border-danger-line bg-danger-bg text-danger',
  };
}

/**
 * Configuración de marca (artboards AppDeskMarca / AppMovilMarca*): nombre,
 * color primario y contacto de la empresa, con vista previa y control de
 * contraste. Solo el propietario (la API también lo exige).
 */
@Component({
  selector: 'ciclo-brand-settings-page',
  imports: [ReactiveFormsModule, Icon, LogoSettings],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './brand-settings.page.html',
  host: { class: 'flex flex-col gap-5 lg:gap-7' },
})
export class BrandSettingsPage {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly context = inject(TenantContextService);

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    primaryColor: ['', [Validators.required, Validators.pattern(HEX_COLOR_PATTERN)]],
    contactEmail: ['', [Validators.email, Validators.maxLength(254)]],
    contactPhone: ['', [Validators.pattern(PHONE_PATTERN)]],
  });

  /** Cambia con cada valor o estado del formulario (incluye `setErrors` con errores de la API). */
  private readonly values = toSignal(this.form.events.pipe(map(() => this.form.getRawValue())), {
    initialValue: this.form.getRawValue(),
  });

  protected readonly logoUrl = inject(TenantLogoService).url;
  protected readonly submitted = signal(false);
  protected readonly saveState = signal<SaveState>('idle');
  protected readonly saving = computed(() => this.saveState() === 'saving');

  /** Color de la vista previa: el escrito si es válido; si no, el guardado. */
  protected readonly previewColor = computed(() => {
    const hex = this.values().primaryColor ?? '';
    return HEX_COLOR_PATTERN.test(hex) ? hex.toUpperCase() : (this.context.tenant()?.settings.primaryColor ?? '#252B33');
  });
  protected readonly previewText = computed(() => contrastTextColor(this.previewColor()));
  /** Como en la app: el texto con color de marca se oscurece si el color es muy claro. */
  protected readonly previewInk = computed(() => brandInkColor(this.previewColor()));
  protected readonly previewSubtle = computed(() => `color-mix(in srgb, ${this.previewColor()} 10%, #FFFFFF)`);
  protected readonly previewName = computed(() => (this.values().name ?? '').trim() || 'Nombre de la empresa');
  protected readonly previewInitials = computed(() => initials(this.previewName()) || '?');

  private readonly linkRatio = computed(() => contrastRatio(this.previewColor(), '#FFFFFF'));
  protected readonly checks = computed(() => [
    check(
      'Texto sobre el botón',
      this.previewText() === '#FFFFFF' ? 'Texto blanco' : 'Texto oscuro (el blanco no alcanza)',
      contrastRatio(this.previewColor(), this.previewText()),
    ),
    check('Enlaces sobre fondo blanco', 'Enlaces y elementos activos', this.linkRatio()),
  ]);
  protected readonly linkWarning = computed(() => this.linkRatio() < MIN_TEXT_CONTRAST);

  protected readonly invalidCount = computed(() => {
    this.values();
    return (['name', 'primaryColor', 'contactEmail', 'contactPhone'] as const).filter((n) => this.invalid(n)).length;
  });

  constructor() {
    this.reset();
  }

  /** El color se marca apenas tiene 7 caracteres; el resto, al intentar guardar. */
  protected invalid(name: 'name' | 'primaryColor' | 'contactEmail' | 'contactPhone'): boolean {
    this.values();
    const control = this.form.controls[name];
    if (control.valid) return false;
    return this.submitted() || (name === 'primaryColor' && control.value.length >= 7);
  }

  protected onHex(event: Event): void {
    let value = (event.target as HTMLInputElement).value.trim().toUpperCase();
    if (value && !value.startsWith('#')) value = `#${value}`;
    this.form.controls.primaryColor.setValue(value);
    this.saveState.set('idle');
  }

  protected onPicker(event: Event): void {
    this.form.controls.primaryColor.setValue((event.target as HTMLInputElement).value.toUpperCase());
    this.saveState.set('idle');
  }

  protected reset(): void {
    const tenant = this.context.tenant();
    this.form.reset({
      name: tenant?.name ?? '',
      primaryColor: tenant?.settings.primaryColor ?? '',
      contactEmail: tenant?.settings.contactEmail ?? '',
      contactPhone: tenant?.settings.contactPhone ?? '',
    });
    this.submitted.set(false);
    this.saveState.set('idle');
  }

  async save(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.saving()) return;

    const value = this.form.getRawValue();
    const body: UpdateTenantSettings = {
      name: value.name.trim(),
      primaryColor: value.primaryColor.toUpperCase(),
      contactEmail: value.contactEmail.trim() || null,
      contactPhone: value.contactPhone.trim() || null,
    };
    this.saveState.set('saving');
    try {
      const tenant = await firstValueFrom(this.http.patch<CurrentTenant>(`${API}/tenants/current/settings`, body));
      this.context.replace(tenant);
      this.reset();
      this.saveState.set('saved');
      // El selector de empresa muestra nombre y color: se actualiza sin bloquear.
      void this.session.refresh().catch(() => undefined);
    } catch (error) {
      // Un 422 marca los campos que la API rechazó; cualquier otro error es de conexión.
      for (const field of Object.keys(apiFieldErrors(error))) {
        this.form.get(field)?.setErrors({ server: true });
      }
      this.saveState.set('error');
    }
  }
}
