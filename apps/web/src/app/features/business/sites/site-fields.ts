import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { map, startWith, switchMap } from 'rxjs';
import { toObservable } from '@angular/core/rxjs-interop';
import { Icon } from '../../../shared/ui/icon';
import { blank, type SiteGroup } from '../form-utils';

const NAME_SUGGESTIONS = ['Casa', 'Local', 'Depósito', 'Oficina'];

/** Campos de una sede (alta de cliente, alta y edición de sede). */
@Component({
  selector: 'ciclo-site-fields',
  imports: [ReactiveFormsModule, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  template: `
    <ng-container [formGroup]="group()">
      <div class="flex flex-col gap-1.5">
        <label for="f-sName" class="text-sm font-medium"
          >Nombre de la sede <span class="font-normal text-muted">(opcional)</span></label
        >
        <input
          id="f-sName"
          class="field"
          autocomplete="off"
          maxlength="80"
          formControlName="name"
          [readOnly]="readonly()"
          aria-describedby="h-sName"
        />
        <div id="h-sName" class="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span>Sugerencias:</span>
          @for (s of suggestions; track s) {
            <button
              type="button"
              class="focus-ring min-h-9 cursor-pointer rounded-full border px-3 text-sm font-medium"
              [class]="
                isName(s)
                  ? 'border-primary bg-primary-subtle text-primary-ink'
                  : 'border-line-strong bg-surface text-ink-soft'
              "
              [attr.aria-pressed]="isName(s)"
              [disabled]="readonly()"
              (click)="group().controls.name.setValue(s)"
            >
              {{ s }}
            </button>
          }
        </div>
      </div>

      <div class="grid gap-5 sm:grid-cols-[2fr_1fr]">
        <div class="flex flex-col gap-1.5">
          <label for="f-sStreet" class="text-sm font-medium"
            >Calle y número
            <span class="text-xs font-semibold text-muted">· Obligatorio</span></label
          >
          <input
            id="f-sStreet"
            class="field"
            autocomplete="off"
            maxlength="160"
            placeholder="Av. Cabildo 2150"
            formControlName="streetAddress"
            [readOnly]="readonly()"
            [attr.aria-invalid]="streetError() ? true : null"
            [attr.aria-describedby]="streetError() ? 'e-sStreet' : null"
          />
          @if (streetError(); as e) {
            <p id="e-sStreet" class="m-0 flex items-center gap-1.5 text-sm font-medium text-danger">
              <ciclo-icon name="alert" [size]="16" [stroke]="2.25" />{{ e }}
            </p>
          }
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="f-sDetails" class="text-sm font-medium">Piso, depto o local</label>
          <input
            id="f-sDetails"
            class="field"
            autocomplete="off"
            maxlength="80"
            placeholder="4° B"
            formControlName="addressDetails"
            [readOnly]="readonly()"
          />
        </div>
      </div>

      <div class="grid gap-5 sm:grid-cols-3">
        <div class="flex flex-col gap-1.5">
          <label for="f-sLocality" class="text-sm font-medium"
            >Localidad <span class="text-xs font-semibold text-muted">· Obligatorio</span></label
          >
          <input
            id="f-sLocality"
            class="field"
            autocomplete="off"
            maxlength="80"
            placeholder="CABA"
            formControlName="locality"
            [readOnly]="readonly()"
            [attr.aria-invalid]="localityError() ? true : null"
            [attr.aria-describedby]="localityError() ? 'e-sLocality' : null"
          />
          @if (localityError(); as e) {
            <p
              id="e-sLocality"
              class="m-0 flex items-center gap-1.5 text-sm font-medium text-danger"
            >
              <ciclo-icon name="alert" [size]="16" [stroke]="2.25" />{{ e }}
            </p>
          }
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="f-sProvince" class="text-sm font-medium">Provincia</label>
          <input
            id="f-sProvince"
            class="field"
            autocomplete="off"
            maxlength="80"
            formControlName="province"
            [readOnly]="readonly()"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="f-sPostal" class="text-sm font-medium">Código postal</label>
          <input
            id="f-sPostal"
            class="field"
            autocomplete="off"
            maxlength="12"
            formControlName="postalCode"
            [readOnly]="readonly()"
          />
        </div>
      </div>

      <div class="flex flex-col gap-1.5">
        <div class="flex items-baseline justify-between gap-3">
          <label for="f-sAccess" class="text-sm font-medium">Indicaciones de acceso</label>
          <span aria-hidden="true" class="text-xs text-muted tabular-nums"
            >{{ accessCount() }} / 1000</span
          >
        </div>
        <textarea
          id="f-sAccess"
          class="field min-h-24! py-3!"
          rows="3"
          maxlength="1000"
          placeholder="Por ejemplo: portero eléctrico 4B, solo por la mañana."
          formControlName="accessNotes"
          [readOnly]="readonly()"
          aria-describedby="h-sAccess"
        ></textarea>
        <p id="h-sAccess" class="m-0 text-sm text-muted">
          Horarios, timbre, portería, llaves. Es lo que lee el técnico antes de ir.
        </p>
      </div>
    </ng-container>
  `,
})
export class SiteFields {
  readonly group = input.required<SiteGroup>();
  /** Mostrar errores (después de intentar guardar). */
  readonly showErrors = input(false);
  readonly readonly = input(false);

  protected readonly suggestions = NAME_SUGGESTIONS;

  /** Se recalcula con cada cambio de valor o de estado del grupo. */
  private readonly changes = toSignal(
    toObservable(this.group).pipe(
      switchMap((g) =>
        g.events.pipe(
          startWith(null),
          map(() => ({})),
        ),
      ),
    ),
    { initialValue: {} },
  );

  protected readonly streetError = computed(() => {
    this.changes();
    const c = this.group().controls.streetAddress;
    if (!this.showErrors() || (c.valid && !blank(c))) return null;
    return blank(c) ? 'Ingresá la calle y el número.' : 'Revisá la calle: hasta 160 caracteres.';
  });

  protected readonly localityError = computed(() => {
    this.changes();
    const c = this.group().controls.locality;
    if (!this.showErrors() || (c.valid && !blank(c))) return null;
    return blank(c) ? 'Ingresá la localidad.' : 'Revisá la localidad: hasta 80 caracteres.';
  });

  protected readonly accessCount = computed(() => {
    this.changes();
    return this.group().controls.accessNotes.value.length;
  });

  protected isName(s: string): boolean {
    this.changes();
    return this.group().controls.name.value.trim().toLowerCase() === s.toLowerCase();
  }
}
