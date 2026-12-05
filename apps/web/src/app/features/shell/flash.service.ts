import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/**
 * Aviso de confirmación que sobrevive a una navegación («Cliente creado.»):
 * se pide antes de navegar, se muestra en la pantalla de destino y se borra
 * en la navegación siguiente.
 */
@Injectable({ providedIn: 'root' })
export class FlashService {
  private readonly state = signal<{ text: string; shown: boolean } | null>(null);
  readonly message = () => this.state()?.text ?? null;

  constructor() {
    const subscription = inject(Router)
      .events.pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => {
        const current = this.state();
        if (!current) return;
        this.state.set(current.shown ? null : { ...current, shown: true });
      });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }

  /** Para mostrar después de la próxima navegación. */
  show(text: string): void {
    this.state.set({ text, shown: false });
  }

  /** Para mostrar ya, en la pantalla actual (p. ej. «Guardar y cargar otro»). */
  showNow(text: string): void {
    this.state.set({ text, shown: true });
  }

  clear(): void {
    this.state.set(null);
  }
}
