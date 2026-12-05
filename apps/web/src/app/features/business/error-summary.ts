import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Icon } from '../../shared/ui/icon';

export interface FieldError {
  /** Id del control (o del grupo) que hay que revisar. */
  id: string;
  text: string;
}

/**
 * Resumen de errores arriba del formulario (diseño: «Revisá N campos para
 * guardar»). Cada error lleva al campo. El formulario le pasa el foco al
 * enviar con errores (`id="form-errors"`).
 */
@Component({
  selector: 'ciclo-error-summary',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <div
      id="form-errors"
      role="alert"
      tabindex="-1"
      class="flex gap-3 rounded-[10px] border border-danger-line bg-danger-bg px-4 py-3.5 outline-none"
    >
      <ciclo-icon [name]="network() ? 'wifiOff' : 'alert'" class="mt-px flex-none text-danger" />
      <div class="flex flex-col gap-1">
        <span class="text-[15px] font-semibold text-danger">{{ title() }}</span>
        @if (network()) {
          <span class="text-sm leading-5 text-ink-soft"
            >Revisá tu conexión e intentá de nuevo. Lo que cargaste se mantiene.</span
          >
        }
        @for (e of errors(); track e.id) {
          <a
            [href]="'#' + e.id"
            class="focus-ring w-fit text-sm leading-5 text-ink-soft underline"
            (click)="go($event, e.id)"
            >{{ e.text }}</a
          >
        }
      </div>
    </div>
  `,
})
export class ErrorSummary {
  readonly errors = input<readonly FieldError[]>([]);
  /** Error de conexión o del servidor, sin campos para marcar. */
  readonly network = input(false);

  protected readonly title = computed(() => {
    if (this.network()) return 'No pudimos guardar';
    const n = this.errors().length;
    return n === 1 ? 'Revisá 1 campo para guardar.' : `Revisá ${n} campos para guardar.`;
  });

  protected go(event: Event, id: string): void {
    event.preventDefault();
    const target = document.getElementById(id);
    const focusable = target?.matches('input, textarea, select, button')
      ? target
      : target?.querySelector<HTMLElement>('input, textarea, select, button');
    (focusable ?? target)?.focus();
  }
}

/** Le pasa el foco al resumen de errores después del próximo render. */
export function focusErrorSummary(): void {
  setTimeout(() => document.getElementById('form-errors')?.focus());
}
