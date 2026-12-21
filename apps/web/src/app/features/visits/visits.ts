import { inject } from '@angular/core';
import type { Capacity } from '../business/business';
import { TenantContextService } from '../../core/tenant/tenant-context.service';
import {
  type ChecklistItem,
  daysBetween,
  type MaterialLine,
  type Priority,
  type ServiceType,
  todayIn,
  type WorkOrderEquipment,
  type WorkOrderStatus,
} from '../work-orders/work-orders';

/** «Mis visitas» (API `/my-visits`, Hito 3): lo que ve quien hace el trabajo. */

export interface VisitSite {
  name: string | null;
  streetAddress: string;
  addressDetails: string | null;
  locality: string;
  province: string | null;
  postalCode: string | null;
  accessNotes: string | null;
  customer: { displayName: string; contactName: string | null; contactPhone: string | null };
}

export interface VisitSummary {
  id: string;
  number: number;
  status: WorkOrderStatus;
  /** Motivo del estado actual (pausa, aprobación, cancelación). */
  statusReason: string | null;
  statusChangedAt: string | null;
  serviceType: ServiceType;
  priority: Priority;
  description: string;
  scheduledDate: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  completedAt: string | null;
  overdue: boolean;
  site: VisitSite;
  equipment: WorkOrderEquipment | null;
  checklistProgress: { done: number; total: number; requiredPending: number };
  version: number;
}

export interface PastIntervention {
  id: string;
  number: number;
  serviceType: ServiceType;
  scheduledDate: string | null;
  assignee: { id: string; displayName: string } | null;
  resultSummary: string | null;
  completedAt: string;
}

export interface Visit extends Omit<VisitSummary, 'equipment'> {
  equipment:
    (WorkOrderEquipment & { serialNumber: string | null; capacity: Capacity | null }) | null;
  equipmentHistory: PastIntervention[];
  /** Fecha del mantenimiento abierto del equipo (el técnico ve solo la fecha). */
  nextMaintenanceDue: string | null;
  checklist: ChecklistItem[];
  resultSummary: string | null;
  materials: MaterialLine[];
  startedAt: string | null;
  allowedTransitions: { to: WorkOrderStatus; requiresReason: boolean }[];
}

export interface VisitList {
  /** Hoy en la zona horaria de la empresa. */
  today: string;
  items: VisitSummary[];
}

export interface SiteEquipment extends WorkOrderEquipment {
  serialNumber: string | null;
}

export type VisitTab = 'hoy' | 'proximas' | 'historial';

export function isVisitTab(value: unknown): value is VisitTab {
  return value === 'hoy' || value === 'proximas' || value === 'historial';
}

/** Mismos límites que la API. */
export const NOTE_MAX = 500;
export const RESULT_MAX = 4000;
export const REASON_MAX = 1000;
export const MATERIALS_MAX = 30;

// ---------------------------------------------------------------------------
// Lista: Hoy (en curso, la próxima, más tarde, frenadas, pendientes y
// terminadas), Próximas por día e Historial.
// ---------------------------------------------------------------------------

export interface TodayGroups {
  /** En curso, de cualquier día. */
  inProgress: VisitSummary[];
  /** Agendadas para hoy, por horario: la primera va destacada. */
  scheduled: VisitSummary[];
  /** En pausa o esperando aprobación, de hoy. */
  stopped: VisitSummary[];
  /** De días anteriores que no se terminaron. */
  pending: VisitSummary[];
  /** De días que vienen, por día y horario. */
  upcoming: VisitSummary[];
}

const byAgenda = (a: VisitSummary, b: VisitSummary) =>
  `${a.scheduledDate ?? ''}${a.windowStart ?? '00'}`.localeCompare(
    `${b.scheduledDate ?? ''}${b.windowStart ?? '00'}`,
  ) || a.number - b.number;

export function groupVisits(items: readonly VisitSummary[], today: string): TodayGroups {
  const sorted = [...items].sort(byAgenda);
  const day = (v: VisitSummary) => (v.scheduledDate ? daysBetween(today, v.scheduledDate) : -1);
  const inProgress = sorted.filter((v) => v.status === 'IN_PROGRESS');
  const rest = sorted.filter((v) => v.status !== 'IN_PROGRESS');
  return {
    inProgress,
    scheduled: rest.filter((v) => day(v) === 0 && v.status === 'SCHEDULED'),
    stopped: rest.filter((v) => day(v) === 0 && v.status !== 'SCHEDULED'),
    pending: rest.filter((v) => day(v) < 0),
    upcoming: rest.filter((v) => day(v) > 0),
  };
}

/** Visitas que vienen, agrupadas por día (en el orden de la lista). */
export function byDay(items: readonly VisitSummary[]): { date: string; items: VisitSummary[] }[] {
  const days: { date: string; items: VisitSummary[] }[] = [];
  for (const v of items) {
    const date = v.scheduledDate ?? '';
    const last = days[days.length - 1];
    if (last?.date === date) last.items.push(v);
    else days.push({ date, items: [v] });
  }
  return days;
}

/** Terminada hoy, según la zona horaria de la empresa. */
export function completedOn(v: VisitSummary, today: string, timeZone: string | undefined): boolean {
  return (
    v.status === 'COMPLETED' &&
    !!v.completedAt &&
    todayIn(timeZone, new Date(v.completedAt)) === today
  );
}

// ---------------------------------------------------------------------------
// Datos para llegar y trabajar.
// ---------------------------------------------------------------------------

/** Link a Google Maps con la dirección (sin coordenadas: alcanza para llegar). */
export function mapsHref(site: Pick<VisitSite, 'streetAddress' | 'locality' | 'province'>): string {
  const query = [site.streetAddress, site.locality, site.province, 'Argentina']
    .filter(Boolean)
    .join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** «Av. Mitre 845, Avellaneda» */
export function addressShort(site: Pick<VisitSite, 'streetAddress' | 'locality'>): string {
  return `${site.streetAddress}, ${site.locality}`;
}

/** Con quién hablar: el contacto o, si no hay, el cliente. */
export function contactName(site: VisitSite): string {
  return site.customer.contactName ?? site.customer.displayName;
}

export const PAUSE_REASONS = [
  'Falta un repuesto',
  'No había nadie',
  'No pude entrar',
  'Otro',
] as const;
export type PauseReason = (typeof PAUSE_REASONS)[number];

/** «Falta un repuesto: el capacitor», «No había nadie.» o lo que se escribió en «Otro». */
export function pauseText(reason: PauseReason, detail: string): string {
  const text = detail.trim();
  if (reason === 'Otro') return text;
  return text ? `${reason}: ${text}` : `${reason}.`;
}

/** Materiales para guardar: sin filas vacías, cantidad «1» si no se escribió. */
export function materialsToSave(lines: readonly MaterialLine[]): MaterialLine[] {
  return lines
    .map((m) => ({ quantity: m.quantity.trim() || '1', description: m.description.trim() }))
    .filter((m) => m.description);
}

/** «1 × Cinta para cañería, 2 × Filtro» o «Ninguno». */
export function materialsText(lines: readonly MaterialLine[]): string {
  return lines.map((m) => `${m.quantity || '1'} × ${m.description}`).join(', ') || 'Ninguno';
}

/** Base de las rutas de visitas de la empresa activa. */
export function visitsBase() {
  const context = inject(TenantContextService);
  return {
    /** La lista: para el técnico es su inicio. */
    list: () =>
      context.tenant()?.role === 'TECHNICIAN'
        ? ['/', context.slug() ?? '']
        : ['/', context.slug() ?? '', 'visitas'],
    visit: (id: string, ...rest: string[]) => ['/', context.slug() ?? '', 'visitas', id, ...rest],
  };
}
