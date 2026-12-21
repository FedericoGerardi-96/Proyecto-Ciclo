import { HttpClient, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API, apiErrorCode, apiFieldErrors } from '../../core/api/api';
import { Icon } from '../../shared/ui/icon';
import {
  addressLine1,
  addressLine2,
  equipmentTitle,
  isNotFound,
  plural,
  telHref,
} from '../business/business';
import { Loading, LoadError } from '../business/states';
import { type NextMaintenanceInput, planDate } from '../maintenance/maintenance';
import {
  NextVisitField,
  NO_NEXT_VISIT,
  nextVisitDate,
  nextVisitInput,
  type NextVisitValue,
} from '../maintenance/maintenance-ui';
import { FlashService } from '../shell/flash.service';
import { OrderTags, tenantToday } from '../work-orders/order-ui';
import {
  type ChecklistItem,
  type MaterialLine,
  orderEquipment,
  orderNumber,
  serviceLabel,
  whenText,
  type WorkOrderStatus,
} from '../work-orders/work-orders';
import {
  addressShort,
  contactName,
  mapsHref,
  MATERIALS_MAX,
  materialsText,
  materialsToSave,
  NOTE_MAX,
  PAUSE_REASONS,
  type PauseReason,
  pauseText,
  REASON_MAX,
  RESULT_MAX,
  type SiteEquipment,
  type Visit,
  type VisitList,
  visitsBase,
} from './visits';

type Sheet = 'falta' | 'equipo' | 'confirmar' | 'pausar' | 'aprobacion';
type SaveState = 'saving' | 'saved' | 'error';
/** `unsaved`: se escribió algo que todavía no se mandó. */
type TextState = 'unsaved' | SaveState;

/** Cómo terminó la pantalla: finalizada, o la oficina se la llevó. */
type Outcome =
  { kind: 'done'; text: string } | { kind: 'taken' } | { kind: 'cancelled'; reason: string | null };

/** La oficina cambió la visita: ya no se puede seguir acá. */
class VisitGone extends Error {}

/**
 * Trabajo en curso (diseño Visitas, vista «trabajo»), pensado para el
 * celular y con mala señal:
 * - Cada paso, cada nota, el resultado y los materiales se guardan solos y
 *   sin versión (reintentar no duplica nada). Un paso solo se ve marcado
 *   cuando la API confirmó; si falla, queda sin marcar con «Reintentar».
 * - Pausar, pedir aprobación y finalizar se confirman en una hoja. Si se
 *   corta la conexión, lo escrito queda y se puede reintentar.
 * - Si la oficina reasigna o cancela la visita, se avisa sin perder lo que
 *   no se llegó a guardar.
 */
@Component({
  selector: 'ciclo-visit-work-page',
  imports: [RouterLink, Icon, Loading, LoadError, OrderTags, NextVisitField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './visit-work.page.html',
  host: {
    class: 'flex flex-col gap-5 max-w-[760px] pb-32',
    '(document:keydown.escape)': 'closeSheet()',
  },
})
export class VisitWorkPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly flash = inject(FlashService);
  protected readonly links = visitsBase();
  protected readonly today = tenantToday();

  protected readonly noteMax = NOTE_MAX;
  protected readonly resultMax = RESULT_MAX;
  protected readonly reasonMax = REASON_MAX;
  protected readonly reasons = PAUSE_REASONS;
  protected readonly equipmentName = orderEquipment;

  readonly visitId = input.required<string>();

  protected readonly visit = httpResource<Visit>(() => `${API}/my-visits/${this.visitId()}`);
  private readonly current = computed(() =>
    this.visit.hasValue() ? this.visit.value() : undefined,
  );

  protected readonly outcome = signal<Outcome | null>(null);

  protected readonly state = computed(() => {
    if (this.outcome()) return 'outcome';
    if (this.visit.error()) return isNotFound(this.visit.error()) ? 'not-found' : 'error';
    const v = this.current();
    return v?.status === 'IN_PROGRESS' ? 'ready' : 'loading';
  });

  // ---- Lo que se está cargando ------------------------------------------------------
  protected readonly items = signal<ChecklistItem[]>([]);
  protected readonly stepState = signal<Record<string, SaveState>>({});
  /** Lo último que se quiso guardar de cada paso, para «Reintentar». */
  private readonly stepWanted: Record<string, { done?: boolean; note?: string | null }> = {};
  protected readonly noteOpen = signal<string | null>(null);
  protected readonly noteDraft = signal('');

  protected readonly result = signal('');
  protected readonly resultState = signal<TextState | null>(null);
  protected readonly materials = signal<MaterialLine[]>([]);
  protected readonly materialsState = signal<TextState | null>(null);

  protected readonly infoOpen = signal(false);

  private loadedId: string | null = null;

  constructor() {
    // Lo cargado se toma una sola vez: después manda lo que está en pantalla.
    effect(() => {
      const v = this.current();
      if (!v) return;
      untracked(() => {
        if (this.outcome()) return;
        if (v.status !== 'IN_PROGRESS') {
          // Sin empezar, en pausa o cerrada: la ficha muestra qué pasa.
          void this.router.navigate(this.links.visit(v.id), { replaceUrl: true });
          return;
        }
        if (this.loadedId === v.id) return;
        this.loadedId = v.id;
        this.items.set(v.checklist);
        this.result.set(v.resultSummary ?? '');
        this.materials.set(v.materials.map((m) => ({ ...m })));
      });
    });
  }

  protected readonly view = computed(() => {
    const v = this.current();
    if (!v) return null;
    const phone = v.site.customer.contactPhone;
    return {
      number: orderNumber(v.number),
      service: serviceLabel(v.serviceType),
      customer: v.site.customer.displayName,
      address1: addressLine1(v.site),
      address2: addressLine2(v.site),
      addressShort: addressShort(v.site),
      maps: mapsHref(v.site),
      contact: contactName(v.site),
      phone,
      tel: phone ? telHref(phone) : null,
    };
  });

  protected readonly progress = computed(() => {
    const list = this.items();
    const done = list.filter((i) => i.done).length;
    return {
      done,
      total: list.length,
      text: `${done} de ${list.length}`,
      pct: list.length ? Math.round((done / list.length) * 100) : 0,
    };
  });

  /** Lo que falta para finalizar, en el orden de la pantalla. */
  protected readonly missing = computed(() => {
    const steps = this.items()
      .filter((i) => i.required && !i.done)
      .map((i) => ({ label: i.label, target: `paso-${i.id}` }));
    if (!this.result().trim()) steps.push({ label: 'Contar qué hiciste', target: 't-texto' });
    return steps;
  });

  // ---- Pasos ---------------------------------------------------------------------------
  protected toggle(item: ChecklistItem, event: Event): void {
    // El tilde se ve recién cuando la API confirma: hasta entonces, como estaba.
    (event.target as HTMLInputElement).checked = item.done;
    if (this.stepState()[item.id] === 'saving') return;
    void this.saveStep(item.id, { done: !item.done });
  }

  protected retryStep(id: string): void {
    void this.saveStep(id, this.stepWanted[id] ?? {});
  }

  protected openNote(item: ChecklistItem): void {
    if (this.noteOpen() === item.id) {
      this.noteOpen.set(null);
      return;
    }
    this.noteOpen.set(item.id);
    this.noteDraft.set(item.note ?? '');
    setTimeout(() => document.getElementById(`nota-${item.id}`)?.focus());
  }

  protected async saveNote(item: ChecklistItem): Promise<void> {
    const note = this.noteDraft().trim() || null;
    if (await this.saveStep(item.id, { note })) this.noteOpen.set(null);
  }

  private async saveStep(
    id: string,
    body: { done?: boolean; note?: string | null },
  ): Promise<boolean> {
    const v = this.current();
    if (!v) return false;
    this.stepWanted[id] = body;
    this.stepState.update((s) => ({ ...s, [id]: 'saving' }));
    try {
      const saved = await this.guard(
        firstValueFrom(
          this.http.put<ChecklistItem>(`${API}/my-visits/${v.id}/checklist/${id}`, body),
        ),
      );
      this.items.update((list) => list.map((i) => (i.id === id ? saved : i)));
      this.stepState.update((s) => ({ ...s, [id]: 'saved' }));
      return true;
    } catch (error) {
      if (error instanceof VisitGone) return false;
      this.stepState.update((s) => ({ ...s, [id]: 'error' }));
      return false;
    }
  }

  // ---- Resultado y materiales -----------------------------------------------------------
  protected onResult(value: string): void {
    this.result.set(value);
    this.resultState.set('unsaved');
  }

  protected saveResult(): void {
    const s = this.resultState();
    if (s !== 'unsaved' && s !== 'error') return;
    void this.saveReport({ resultSummary: this.result().trim() || null }, this.resultState);
  }

  protected setMaterial(i: number, patch: Partial<MaterialLine>): void {
    this.materials.update((list) => list.map((m, j) => (j === i ? { ...m, ...patch } : m)));
    this.materialsState.set('unsaved');
  }

  protected addMaterial(): void {
    if (this.materials().length >= MATERIALS_MAX) return;
    this.materials.update((list) => [...list, { quantity: '1', description: '' }]);
    const index = this.materials().length - 1;
    setTimeout(() => document.getElementById(`mat-${index}`)?.focus());
  }

  protected removeMaterial(i: number): void {
    this.materials.update((list) => list.filter((_, j) => j !== i));
    this.materialsState.set('unsaved');
    this.saveMaterials();
  }

  protected saveMaterials(): void {
    const s = this.materialsState();
    if (s !== 'unsaved' && s !== 'error') return;
    void this.saveReport({ materials: materialsToSave(this.materials()) }, this.materialsState);
  }

  protected canAddMaterial(): boolean {
    return this.materials().length < MATERIALS_MAX;
  }

  private async saveReport(
    body: { resultSummary?: string | null; materials?: MaterialLine[] },
    status: typeof this.resultState,
  ): Promise<void> {
    const v = this.current();
    if (!v) return;
    status.set('saving');
    try {
      await this.guard(firstValueFrom(this.http.put(`${API}/my-visits/${v.id}/report`, body)));
      // Si se siguió escribiendo mientras se guardaba, queda pendiente.
      if (status() === 'saving') status.set('saved');
    } catch (error) {
      if (!(error instanceof VisitGone)) status.set('error');
    }
  }

  /** Resultado y materiales juntos, antes de pausar o finalizar (idempotente). */
  private async flushReport(v: Visit): Promise<void> {
    await firstValueFrom(
      this.http.put(`${API}/my-visits/${v.id}/report`, {
        resultSummary: this.result().trim() || null,
        materials: materialsToSave(this.materials()),
      }),
    );
    this.resultState.set(this.resultState() ? 'saved' : null);
    this.materialsState.set(this.materialsState() ? 'saved' : null);
  }

  // ---- Hojas ------------------------------------------------------------------------------
  private readonly sheetEl = viewChild<ElementRef<HTMLElement>>('sheetEl');
  private returnFocus: HTMLElement | null = null;
  protected readonly sheet = signal<Sheet | null>(null);
  protected readonly saving = signal(false);
  protected readonly reason = signal<PauseReason | null>(null);
  protected readonly sheetText = signal('');
  protected readonly sheetError = signal<string | null>(null);
  protected readonly sheetNetwork = signal(false);
  protected readonly sheetMessage = signal<string | null>(null);
  /** Equipo elegido al finalizar: un id, `no` («No está en la lista») o nada. */
  protected readonly equipmentChoice = signal('');

  protected readonly siteEquipment = httpResource<SiteEquipment[]>(() =>
    this.sheet() === 'equipo' ? `${API}/my-visits/${this.visitId()}/site-equipment` : undefined,
  );

  protected readonly sheetTitle = computed(() => {
    switch (this.sheet()) {
      case 'falta': {
        const n = this.missing().length;
        return n === 1 ? 'Falta 1 cosa para finalizar' : `Faltan ${n} cosas para finalizar`;
      }
      case 'equipo':
        return '¿Qué equipo era?';
      case 'confirmar':
        return 'Revisá y finalizá';
      case 'pausar':
        return 'Pausar la visita';
      case 'aprobacion':
        return 'Pedir aprobación';
      default:
        return '';
    }
  });

  /** «¿Cuándo conviene volver?»: solo si se sabe qué equipo es (Hito 4). */
  protected readonly nextVisit = signal<NextVisitValue>(NO_NEXT_VISIT);
  protected readonly nextVisitError = signal<string | null>(null);
  protected readonly canSuggest = computed(() => {
    const v = this.current();
    const choice = this.equipmentChoice();
    return !!v && (!!v.equipment || (!!choice && choice !== 'no'));
  });

  /** Resumen antes de finalizar. */
  protected readonly summary = computed(() => {
    const v = this.current();
    if (!v) return [];
    const optional = this.items().filter((i) => !i.required && !i.done).length;
    const choice = this.equipmentChoice();
    const picked = this.siteEquipment.hasValue()
      ? this.siteEquipment.value().find((e) => e.id === choice)
      : undefined;
    const equipment = v.equipment
      ? `${equipmentTitle(v.equipment)}${v.equipment.location ? ` · ${v.equipment.location}` : ''}`
      : picked
        ? orderEquipment(picked)
        : 'No está en la lista: lo completa la oficina';
    const p = this.progress();
    return [
      { k: 'Equipo', v: equipment },
      {
        k: 'Pasos',
        v: `${p.text}${optional ? ` · queda sin hacer ${plural(optional, 'opcional', 'opcionales')}` : ''}`,
      },
      { k: 'Qué hiciste', v: this.result().trim() },
      { k: 'Materiales', v: materialsText(materialsToSave(this.materials())) },
    ];
  });

  protected readonly suggestedText = computed(() => {
    const due = nextVisitDate(this.nextVisit(), this.today());
    return due ? `Sugerido para el ${planDate(due, this.today())}` : 'Sin sugerir';
  });

  protected openSheet(kind: Sheet): void {
    this.returnFocus ??= document.activeElement as HTMLElement | null;
    this.sheetError.set(null);
    this.sheetNetwork.set(false);
    this.sheetMessage.set(null);
    if (kind === 'pausar' || kind === 'aprobacion') {
      if (this.sheet() !== kind) {
        this.reason.set(null);
        this.sheetText.set('');
      }
    }
    this.sheet.set(kind);
    setTimeout(() => this.sheetEl()?.nativeElement.focus());
  }

  protected closeSheet(): void {
    if (!this.sheet() || this.saving()) return;
    this.sheet.set(null);
    const back = this.returnFocus;
    this.returnFocus = null;
    setTimeout(() => back?.focus());
  }

  /** Mantiene el foco dentro de la hoja con Tab. */
  protected trapFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const root = this.sheetEl()?.nativeElement;
    if (!root) return;
    const els = [...root.querySelectorAll<HTMLElement>('button, input, textarea, a[href]')].filter(
      (el) => !el.hasAttribute('disabled'),
    );
    if (!els.length) return;
    const first = els[0]!;
    const last = els[els.length - 1]!;
    if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /** Desde «Faltan…»: va directo a lo que falta. */
  protected goTo(target: string): void {
    this.sheet.set(null);
    this.returnFocus = null;
    setTimeout(() => {
      const el = document.getElementById(target);
      el?.scrollIntoView({ block: 'center' });
      el?.focus();
    });
  }

  protected finish(): void {
    if (this.missing().length) return this.openSheet('falta');
    const v = this.current();
    if (v && !v.equipment && !this.equipmentChoice()) return this.openSheet('equipo');
    this.openSheet('confirmar');
  }

  protected pickEquipment(id: string): void {
    this.equipmentChoice.set(id);
    this.sheetError.set(null);
  }

  protected equipmentContinue(): void {
    if (!this.equipmentChoice()) {
      this.sheetError.set('Elegí un equipo o «No está en la lista».');
      return;
    }
    this.openSheet('confirmar');
  }

  protected pickReason(reason: PauseReason): void {
    this.reason.set(reason);
    this.sheetError.set(null);
  }

  protected onSheetText(value: string): void {
    this.sheetText.set(value);
    this.sheetError.set(null);
  }

  // ---- Confirmar ---------------------------------------------------------------------------
  protected async confirmFinish(): Promise<void> {
    const start = this.current();
    if (!start || this.saving()) return;
    if (this.canSuggest() && this.nextVisit().choice === 'otra' && !this.nextVisit().date) {
      this.nextVisitError.set('Elegí la fecha o quitá la sugerencia.');
      return;
    }
    this.saving.set(true);
    this.sheetNetwork.set(false);
    this.sheetMessage.set(null);
    const choice = this.equipmentChoice();
    try {
      await this.flushReport(start);
      let v = start;
      if (!v.equipment && choice && choice !== 'no') {
        v = await firstValueFrom(
          this.http.put<Visit>(`${API}/my-visits/${v.id}/equipment`, {
            version: v.version,
            equipmentId: choice,
          }),
        );
        this.visit.value.set(v);
      }
      const next = this.canSuggest() ? nextVisitInput(this.nextVisit()) : null;
      const closed = await this.transition(v, 'COMPLETED', undefined, next ?? undefined);
      this.saving.set(false);
      this.sheet.set(null);
      this.outcome.set({
        kind: 'done',
        text: closed.equipment
          ? 'Ya quedó en el historial del equipo.'
          : choice === 'no'
            ? 'La oficina va a cargar el equipo.'
            : 'Quedó guardada.',
      });
      setTimeout(() => document.getElementById('listo-t')?.focus());
    } catch (error) {
      this.saving.set(false);
      await this.handleSheetError(error);
    }
  }

  protected async send(): Promise<void> {
    const kind = this.sheet();
    const v = this.current();
    if ((kind !== 'pausar' && kind !== 'aprobacion') || !v || this.saving()) return;
    const text = this.sheetText().trim();
    const reason = this.reason();
    let error: string | null = null;
    if (kind === 'pausar') {
      if (!reason) error = 'Elegí un motivo.';
      else if (reason === 'Otro' && !text)
        error = 'Contá qué pasó para que la oficina lo pueda resolver.';
    } else if (!text) error = 'Contá qué trabajo hace falta.';
    if (error) {
      this.sheetError.set(error);
      return;
    }
    this.saving.set(true);
    this.sheetNetwork.set(false);
    this.sheetMessage.set(null);
    try {
      await this.flushReport(v);
      if (kind === 'pausar') await this.transition(v, 'ON_HOLD', pauseText(reason!, text));
      else await this.transition(v, 'WAITING_APPROVAL', text);
      this.saving.set(false);
      this.sheet.set(null);
      this.flash.show(
        kind === 'pausar'
          ? 'Visita en pausa. La oficina ya ve el motivo.'
          : 'Pedido enviado. La oficina habla con el cliente.',
      );
      await this.router.navigate(this.links.list());
    } catch (e) {
      this.saving.set(false);
      await this.handleSheetError(e);
    }
  }

  /**
   * Cambia el estado. Si la oficina tocó la visita mientras tanto (otra
   * versión) y sigue en curso, se reintenta una vez con la versión nueva.
   */
  private async transition(
    v: Visit,
    to: WorkOrderStatus,
    reason?: string,
    nextMaintenance?: NextMaintenanceInput,
  ): Promise<Visit> {
    const post = (version: number) =>
      firstValueFrom(
        this.http.post<Visit>(`${API}/my-visits/${v.id}/transitions`, {
          version,
          to,
          ...(reason ? { reason } : {}),
          ...(nextMaintenance ? { nextMaintenance } : {}),
        }),
      );
    try {
      return await post(v.version);
    } catch (error) {
      if (apiErrorCode(error) !== 'WORK_ORDER_CHANGED') throw error;
      const fresh = await this.refresh();
      if (fresh?.status !== 'IN_PROGRESS') throw error;
      return post(fresh.version);
    }
  }

  private async handleSheetError(error: unknown): Promise<void> {
    const code = apiErrorCode(error);
    if (code === 'WORK_ORDER_NOT_FOUND') return this.gone();
    if (
      code === 'WORK_ORDER_CLOSED' ||
      code === 'WORK_NOT_STARTED' ||
      code === 'INVALID_TRANSITION' ||
      code === 'TRANSITION_NOT_ALLOWED' ||
      code === 'WORK_ORDER_CHANGED'
    ) {
      return this.gone();
    }
    if (code === 'CHECKLIST_INCOMPLETE' || code === 'RESULT_REQUIRED') {
      const fresh = await this.refresh();
      if (fresh) this.items.set(fresh.checklist);
      this.openSheet('falta');
      return;
    }
    if (code === 'WORK_ORDER_HAS_EQUIPMENT') {
      await this.refresh();
      this.equipmentChoice.set('');
      this.sheetMessage.set('La oficina ya eligió el equipo. Revisá y volvé a confirmar.');
      return;
    }
    const fields = apiFieldErrors(error);
    const next = Object.keys(fields).find((k) => k.startsWith('nextMaintenance'));
    if (next) {
      this.nextVisitError.set(fields[next]?.[0] ?? 'Revisá la fecha sugerida.');
      return;
    }
    if (code === 'VALIDATION_ERROR' || code === 'VALIDATION_FAILED') {
      this.sheetMessage.set(
        'Revisá lo que escribiste: algún texto o material es demasiado largo o tiene un símbolo «·».',
      );
      return;
    }
    // Sin respuesta útil: se cortó la conexión o falló el servidor. Lo escrito queda.
    this.sheetNetwork.set(true);
  }

  // ---- La oficina cambió la visita -------------------------------------------------------
  /**
   * Una respuesta que dice que la visita ya no se puede trabajar (404, cerrada,
   * sin empezar…) se convierte en `VisitGone` y la pantalla lo explica.
   */
  private async guard<T>(request: Promise<T>): Promise<T> {
    try {
      return await request;
    } catch (error) {
      const code = apiErrorCode(error);
      if (
        code === 'WORK_ORDER_NOT_FOUND' ||
        code === 'WORK_ORDER_CLOSED' ||
        code === 'WORK_NOT_STARTED'
      ) {
        await this.gone();
        throw new VisitGone();
      }
      throw error;
    }
  }

  /** Vuelve a leer la visita y muestra qué pasó: reasignada, cancelada o frenada. */
  private async gone(): Promise<void> {
    this.sheet.set(null);
    let fresh: Visit | null = null;
    try {
      fresh = await firstValueFrom(this.http.get<Visit>(`${API}/my-visits/${this.visitId()}`));
    } catch (error) {
      if (isNotFound(error)) {
        this.outcome.set({ kind: 'taken' });
        return;
      }
      // Sin conexión no se sabe qué pasó: se avisa en la hoja o el paso.
      this.sheetNetwork.set(true);
      return;
    }
    if (fresh.status === 'CANCELLED') {
      this.outcome.set({ kind: 'cancelled', reason: fresh.statusReason });
      return;
    }
    if (fresh.status === 'IN_PROGRESS') {
      this.visit.value.set(fresh);
      this.sheetMessage.set('La visita cambió recién. Revisá y volvé a intentar.');
      return;
    }
    // En pausa, esperando aprobación o finalizada por la oficina: la ficha lo explica.
    this.flash.show(
      'La oficina cambió esta visita mientras trabajabas. Lo que guardaste sigue guardado.',
    );
    await this.router.navigate(this.links.visit(fresh.id), { replaceUrl: true });
  }

  private async refresh(): Promise<Visit | null> {
    try {
      const fresh = await firstValueFrom(
        this.http.get<Visit>(`${API}/my-visits/${this.visitId()}`),
      );
      this.visit.value.set(fresh);
      return fresh;
    } catch {
      return null;
    }
  }

  // ---- Después ---------------------------------------------------------------------------
  /** Lo escrito que no llegó a guardarse, para copiarlo si la visita ya no es tuya. */
  protected readonly lostText = computed(() => {
    const parts: string[] = [];
    const r = this.resultState();
    if (r && r !== 'saved' && this.result().trim()) parts.push(this.result().trim());
    if (this.noteOpen() && this.noteDraft().trim()) parts.push(this.noteDraft().trim());
    if (this.sheetText().trim()) parts.push(this.sheetText().trim());
    return parts.join('\n\n');
  });
  protected readonly copied = signal(false);

  protected async copyLost(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.lostText());
      this.copied.set(true);
    } catch {
      // Sin portapapeles: el texto sigue a la vista para copiarlo a mano.
    }
  }

  /** La próxima visita, para seguir después de finalizar. */
  private readonly upcoming = httpResource<VisitList>(() =>
    this.outcome()?.kind === 'done' ? `${API}/my-visits` : undefined,
  );
  protected readonly next = computed(() => {
    if (!this.upcoming.hasValue()) return null;
    const { today, items } = this.upcoming.value();
    const v = items.find(
      (x) =>
        x.id !== this.visitId() && x.status === 'SCHEDULED' && (x.scheduledDate ?? '') >= today,
    );
    return v
      ? {
          id: v.id,
          when: whenText(v, this.today()),
          customer: v.site.customer.displayName,
          address: addressShort(v.site),
          line: `${serviceLabel(v.serviceType)} · ${orderEquipment(v.equipment)}`,
          maps: mapsHref(v.site),
          priority: v.priority,
        }
      : null;
  });
}
