import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';
import { API, type CurrentTenant } from '../../core/api/api';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import { TenantLogoService } from '../../core/tenant/tenant-logo.service';
import { initials } from '../../core/theme/theme.service';
import { Icon } from '../../shared/ui/icon';
import { LogoFileService, UnreadableImageError } from './logo-file.service';

type LogoState = 'idle' | 'uploading' | 'removing' | 'uploaded' | 'removed' | 'unreadable' | 'error';

/**
 * Logo de la empresa: se guarda apenas se elige, aparte del formulario de
 * marca. Sin logo, Ciclo muestra las iniciales sobre el color principal.
 */
@Component({
  selector: 'ciclo-logo-settings',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section
      class="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 lg:p-6"
      aria-labelledby="logo-title"
    >
      <div class="flex flex-col gap-1">
        <h2 id="logo-title" class="m-0 text-base font-semibold">Logo</h2>
        <p id="logo-help" class="m-0 text-sm leading-5 text-muted">
          PNG, JPG o WebP. Se ve mejor con fondo transparente o blanco. Sin logo, usamos las iniciales.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-4">
        <div class="flex h-20 min-w-20 items-center justify-center rounded-[10px] border border-line bg-surface p-2">
          @if (logo.url(); as url) {
            <img [src]="url" alt="Logo actual" class="max-h-16 max-w-40 object-contain" />
          } @else {
            <span
              aria-hidden="true"
              class="flex size-14 items-center justify-center rounded-lg bg-primary text-xl font-bold text-primary-contrast"
              >{{ companyInitials() }}</span
            >
            <span class="sr-only">Sin logo</span>
          }
        </div>
        <div class="flex flex-wrap gap-3">
          <input #file type="file" hidden accept="image/png,image/jpeg,image/webp" (change)="onFile($event)" />
          <button
            #choose
            type="button"
            class="btn btn-secondary focus-ring"
            aria-describedby="logo-help"
            [attr.aria-disabled]="busy()"
            [attr.aria-busy]="state() === 'uploading'"
            (click)="!busy() && file.click()"
          >
            @if (state() === 'uploading') {
              <ciclo-icon name="spinner" [size]="18" [stroke]="2.5" class="spin" />Subiendo…
            } @else {
              {{ hasLogo() ? 'Cambiar logo' : 'Subir logo' }}
            }
          </button>
          @if (hasLogo()) {
            <button
              type="button"
              class="btn btn-secondary focus-ring"
              [attr.aria-disabled]="busy()"
              [attr.aria-busy]="state() === 'removing'"
              (click)="remove()"
            >
              {{ state() === 'removing' ? 'Quitando…' : 'Quitar logo' }}
            </button>
          }
        </div>
      </div>

      <!-- Siempre presentes: un lector de pantalla anuncia lo que cambia adentro. -->
      <div class="text-sm leading-5 font-medium">
        <p role="status" class="m-0 text-success">{{ notice() }}</p>
        <p role="alert" class="m-0 text-danger">{{ problem() }}</p>
      </div>
    </section>
  `,
})
export class LogoSettings {
  private readonly http = inject(HttpClient);
  private readonly context = inject(TenantContextService);
  private readonly files = inject(LogoFileService);
  protected readonly logo = inject(TenantLogoService);

  private readonly chooseButton = viewChild.required<ElementRef<HTMLButtonElement>>('choose');

  protected readonly state = signal<LogoState>('idle');
  protected readonly busy = computed(() => this.state() === 'uploading' || this.state() === 'removing');
  protected readonly hasLogo = computed(() => !!this.context.tenant()?.settings.logoVersion);
  protected readonly companyInitials = computed(() => initials(this.context.tenant()?.name ?? '') || '?');

  protected readonly notice = computed(() => {
    if (this.state() === 'uploaded') return 'Logo guardado. Tu equipo ya lo ve.';
    if (this.state() === 'removed') return 'Logo quitado. Volvieron las iniciales.';
    return '';
  });
  protected readonly problem = computed(() => {
    if (this.state() === 'unreadable') return 'No pudimos abrir ese archivo. Elegí una imagen PNG, JPG o WebP.';
    if (this.state() === 'error') return 'No se guardó. Revisá tu conexión e intentá de nuevo.';
    return '';
  });

  protected async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Permite volver a elegir el mismo archivo después de un error.
    input.value = '';
    if (!file || this.busy()) return;

    this.state.set('uploading');
    let image: Blob;
    try {
      image = await this.files.prepare(file);
    } catch (error) {
      this.state.set(error instanceof UnreadableImageError ? 'unreadable' : 'error');
      return;
    }
    await this.save(
      this.http.put<CurrentTenant>(`${API}/tenants/current/logo`, image, { headers: { 'Content-Type': image.type } }),
      'uploaded',
    );
  }

  protected async remove(): Promise<void> {
    if (this.busy()) return;
    this.state.set('removing');
    await this.save(this.http.delete<CurrentTenant>(`${API}/tenants/current/logo`), 'removed');
    // «Quitar logo» desaparece: el foco no se pierde.
    if (this.state() === 'removed') this.chooseButton().nativeElement.focus();
  }

  private async save(request: Observable<CurrentTenant>, done: 'uploaded' | 'removed'): Promise<void> {
    try {
      this.context.replace(await firstValueFrom(request));
      this.state.set(done);
    } catch (error) {
      const rejected = error instanceof HttpErrorResponse && [413, 422].includes(error.status);
      this.state.set(rejected ? 'unreadable' : 'error');
    }
  }
}
