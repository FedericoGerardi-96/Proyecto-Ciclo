import { DestroyRef, inject, type Signal, signal, untracked, effect } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

/**
 * Buscador de un listado sincronizado con la URL (`?q=&pagina=`): al volver
 * desde una ficha, la búsqueda y la página siguen ahí. Lo que se escribe se
 * aplica después de una pausa corta, sin apretar Enter.
 */
export function listQuery(q: Signal<string | undefined>, delayMs = 300) {
  const router = inject(Router);
  const route = inject(ActivatedRoute);
  const text = signal(q() ?? '');
  let timer: ReturnType<typeof setTimeout> | undefined;
  inject(DestroyRef).onDestroy(() => clearTimeout(timer));

  // Si la URL cambia por otro lado (atrás/adelante), el campo la sigue.
  effect(() => {
    const value = q() ?? '';
    untracked(() => {
      if (value.trim() !== text().trim()) text.set(value);
    });
  });

  const apply = (params: Record<string, string | null>) =>
    void router.navigate([], {
      relativeTo: route,
      queryParams: params,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });

  return {
    text: text.asReadonly(),
    input(value: string): void {
      text.set(value);
      clearTimeout(timer);
      timer = setTimeout(() => apply({ q: value.trim() || null, pagina: null }), delayMs);
    },
    /** Borra la búsqueda (y, si se piden, otros parámetros como el filtro). */
    clear(extra: Record<string, string | null> = {}): void {
      clearTimeout(timer);
      text.set('');
      apply({ q: null, pagina: null, ...extra });
    },
    /** Cambia otros parámetros (filtro, página) sin tocar la búsqueda. */
    set(params: Record<string, string | null>): void {
      apply(params);
    },
  };
}

/** `?pagina=3` → 3 (1 si falta o no es válida). */
export function pageNumber(value: string | undefined): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

/** «Mostrando 1–20 de 42». */
export function pageRange(page: number, pageSize: number, count: number, total: number): string {
  if (total === 0) return '0';
  const from = (page - 1) * pageSize + 1;
  return `${from}–${from + count - 1}`;
}
