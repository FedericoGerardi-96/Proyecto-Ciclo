import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Icon } from '../../shared/ui/icon';

/** Esqueleto de carga con un texto para lectores de pantalla. */
@Component({
  selector: 'ciclo-loading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <div aria-busy="true" class="flex flex-col gap-3">
      <span role="status" class="sr-only">{{ text() }}</span>
      <div
        aria-hidden="true"
        class="flex flex-col overflow-hidden rounded-xl border border-line bg-surface"
      >
        @for (row of rows; track row) {
          <div class="flex flex-col gap-2 border-b border-surface-muted px-5 py-4 last:border-b-0">
            <div class="h-3.5 w-2/5 animate-pulse rounded bg-surface-muted"></div>
            <div class="h-3 w-3/5 animate-pulse rounded bg-surface-muted"></div>
          </div>
        }
      </div>
    </div>
  `,
})
export class Loading {
  readonly text = input('Cargando…');
  protected readonly rows = [1, 2, 3, 4];
}

/** Error de conexión con «Reintentar». */
@Component({
  selector: 'ciclo-load-error',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <div
      role="alert"
      class="flex flex-col items-center gap-3 rounded-xl border border-danger-line bg-surface px-6 py-8 text-center"
    >
      <span
        aria-hidden="true"
        class="flex size-16 items-center justify-center rounded-full bg-danger-bg text-danger"
      >
        <ciclo-icon name="wifiOff" [size]="28" [stroke]="1.75" />
      </span>
      <h2 class="m-0 text-lg leading-[26px] font-semibold text-danger">{{ title() }}</h2>
      <p class="m-0 max-w-[420px] text-[15px] leading-[22px] text-ink-soft">{{ text() }}</p>
      <button
        type="button"
        class="btn btn-primary focus-ring mt-2 w-full max-w-[320px]"
        (click)="retry.emit()"
      >
        <ciclo-icon name="refresh" [size]="18" />Reintentar
      </button>
    </div>
  `,
})
export class LoadError {
  readonly title = input('No pudimos cargar la información');
  readonly text = input('Revisá la conexión a internet y volvé a intentar.');
  readonly retry = output();
}

/** «No existe o no es de esta empresa»: la API responde 404 en los dos casos. */
@Component({
  selector: 'ciclo-not-found',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <div
      class="flex flex-col items-center gap-3 rounded-xl border border-line bg-surface px-6 py-8 text-center"
    >
      <span
        aria-hidden="true"
        class="flex size-16 items-center justify-center rounded-full bg-surface-muted text-ink-soft"
      >
        <ciclo-icon name="search" [size]="28" [stroke]="1.75" />
      </span>
      <h1 class="m-0 text-xl font-bold">{{ title() }}</h1>
      <p class="m-0 max-w-[420px] text-[15px] leading-[22px] text-muted">
        Puede que el link esté incompleto o que no sea de esta empresa.
      </p>
      <ng-content />
    </div>
  `,
})
export class NotFound {
  readonly title = input.required<string>();
}
