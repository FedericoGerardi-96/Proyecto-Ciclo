import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../shared/ui/icon';

export interface Crumb {
  label: string;
  /** Ruta (array de `routerLink`). La última miga no lleva link. */
  link?: readonly unknown[];
}

/** Migas en escritorio; en celular, un link para volver al nivel anterior. */
@Component({
  selector: 'ciclo-crumbs',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <nav aria-label="Ruta" class="hidden lg:block">
      <ol class="m-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-sm">
        @for (c of items(); track $index; let last = $last; let first = $first) {
          <li class="flex items-center gap-1.5">
            @if (!first) {
              <ciclo-icon name="chevronRight" [size]="14" class="text-faint" />
            }
            @if (c.link && !last) {
              <a
                [routerLink]="c.link"
                class="focus-ring rounded text-muted underline-offset-2 hover:underline"
                >{{ c.label }}</a
              >
            } @else {
              <span aria-current="page" class="font-medium text-ink-soft">{{ c.label }}</span>
            }
          </li>
        }
      </ol>
    </nav>
    @if (back(); as b) {
      <a
        [routerLink]="b.link"
        class="focus-ring -ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-md px-2 text-[15px] font-medium text-ink-soft lg:hidden"
      >
        <ciclo-icon name="chevronLeft" [size]="18" />{{ b.label }}
      </a>
    }
  `,
})
export class Crumbs {
  readonly items = input.required<readonly Crumb[]>();
  protected readonly back = computed(() => {
    const list = this.items();
    const prev = list.length > 1 ? list[list.length - 2] : undefined;
    return prev?.link ? prev : null;
  });
}
