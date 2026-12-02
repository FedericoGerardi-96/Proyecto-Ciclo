import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Logo de Ciclo (marca de la plataforma, no de la empresa). */
@Component({
  selector: 'ciclo-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex items-center gap-2.5' },
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 28 28" aria-hidden="true">
      <circle
        cx="14"
        cy="14"
        r="11"
        fill="none"
        [attr.stroke]="color()"
        stroke-width="3"
        stroke-dasharray="52 17"
        stroke-linecap="round"
      />
      <circle cx="14" cy="14" r="3.5" [attr.fill]="color()" />
    </svg>
    <span class="font-bold tracking-[-0.02em]" [style.font-size.px]="size() - 7">ciclo</span>
  `,
})
export class CicloLogo {
  /** `light` sobre fondo oscuro, `dark` sobre fondo claro. */
  readonly tone = input<'light' | 'dark'>('dark');
  readonly size = input(26);

  protected color(): string {
    return this.tone() === 'light' ? '#FFFFFF' : '#252B33';
  }
}
