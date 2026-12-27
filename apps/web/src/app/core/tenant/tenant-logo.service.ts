import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API } from '../api/api';

/**
 * Logo de la empresa activa como dirección para `<img>`. La API exige sesión y
 * `X-Tenant`, que una etiqueta `<img>` no puede mandar: se baja como cualquier
 * otro dato. Si falla no es un error para la persona: quedan las iniciales.
 */
@Injectable({ providedIn: 'root' })
export class TenantLogoService {
  private readonly http = inject(HttpClient);
  private readonly urlState = signal<string | null>(null);
  private current: string | null = null;

  readonly url = this.urlState.asReadonly();

  /** Muestra la versión indicada (`empresa` + `logoVersion`); null = sin logo. */
  async show(slug: string, version: string | null): Promise<void> {
    const key = version ? `${slug}/${version}` : null;
    if (key === this.current) return;
    this.clear();
    this.current = key;
    if (!key) return;
    try {
      const image = await firstValueFrom(this.http.get(`${API}/tenants/current/logo`, { responseType: 'blob' }));
      // Mientras bajaba se pudo cambiar de empresa o de logo.
      if (this.current === key) this.urlState.set(URL.createObjectURL(image));
    } catch {
      // Permite volver a intentarlo la próxima vez que se pida.
      if (this.current === key) this.current = null;
    }
  }

  clear(): void {
    const url = this.urlState();
    if (url) URL.revokeObjectURL(url);
    this.urlState.set(null);
    this.current = null;
  }
}
