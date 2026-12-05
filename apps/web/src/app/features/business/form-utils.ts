import {
  type AbstractControl,
  type FormGroup,
  NonNullableFormBuilder,
  Validators,
} from '@angular/forms';
import { apiFieldErrors } from '../../core/api/api';
import type { SiteInput } from './business';
import { optional } from './business';

/** Mismo formato que valida la API para los teléfonos. */
export const PHONE_PATTERN = /^[0-9+()\-\s]{6,40}$/;
/** Email con dominio (`nombre@dominio.com`), más estricto que `Validators.email`. */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function siteGroup(fb: NonNullableFormBuilder) {
  return fb.group({
    name: ['', [Validators.maxLength(80)]],
    streetAddress: ['', [Validators.required, Validators.maxLength(160)]],
    addressDetails: ['', [Validators.maxLength(80)]],
    locality: ['', [Validators.required, Validators.maxLength(80)]],
    province: ['', [Validators.maxLength(80)]],
    postalCode: ['', [Validators.maxLength(12)]],
    accessNotes: ['', [Validators.maxLength(1000)]],
  });
}

export type SiteGroup = ReturnType<typeof siteGroup>;

export function siteInput(group: SiteGroup): SiteInput {
  const v = group.getRawValue();
  return {
    name: optional(v.name),
    streetAddress: v.streetAddress.trim(),
    addressDetails: optional(v.addressDetails),
    locality: v.locality.trim(),
    province: optional(v.province),
    postalCode: optional(v.postalCode),
    accessNotes: optional(v.accessNotes),
  };
}

/** Algún campo de la sede tiene texto (en el alta de cliente la sede es opcional). */
export function siteTouched(group: SiteGroup): boolean {
  return Object.values(group.getRawValue()).some((v) => v.trim() !== '');
}

/** Texto obligatorio: los espacios solos no cuentan. */
export function blank(control: AbstractControl<string>): boolean {
  return control.value.trim() === '';
}

/**
 * Marca los campos que rechazó la API (422, `details.fields`). `rename`
 * traduce nombres de la API a controles del formulario (`site.locality` ya
 * funciona como ruta). Devuelve si marcó alguno: si no, el error fue de
 * conexión o del servidor.
 */
export function markServerErrors(
  form: FormGroup,
  error: unknown,
  rename: Record<string, string> = {},
): boolean {
  let marked = false;
  for (const field of Object.keys(apiFieldErrors(error))) {
    const control = form.get(rename[field] ?? field);
    if (control) {
      control.setErrors({ server: true });
      marked = true;
    }
  }
  return marked;
}
