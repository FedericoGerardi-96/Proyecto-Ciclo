import type { IconName } from '../../shared/ui/icon';
import type { Capacity, EquipmentType } from '../business/business';
import { equipmentTitle } from '../business/business';

/** Órdenes de trabajo (API `/work-orders`, Hito 3). */

export type WorkOrderStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'ON_HOLD'
  | 'WAITING_APPROVAL'
  | 'COMPLETED'
  | 'CANCELLED';

export type ServiceType =
  'INSTALLATION' | 'PREVENTIVE_MAINTENANCE' | 'REPAIR' | 'INSPECTION' | 'OTHER';

export type Priority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

/** Una persona de la empresa (`id` es el de su membresía). */
export interface Person {
  id: string;
  displayName: string;
}

export interface WorkOrderEquipment {
  id: string;
  type: EquipmentType;
  brand: string | null;
  model: string | null;
  location: string | null;
}

interface WorkOrderBase {
  id: string;
  number: number;
  status: WorkOrderStatus;
  /** Motivo del estado actual (pausa, aprobación, cancelación). */
  statusReason: string | null;
  serviceType: ServiceType;
  priority: Priority;
  description: string;
  scheduledDate: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  assignee: Person | null;
  completedAt: string | null;
}

export interface WorkOrderSummary extends WorkOrderBase {
  overdue: boolean;
  site: {
    id: string;
    name: string | null;
    streetAddress: string;
    addressDetails: string | null;
    locality: string;
    customer: { id: string; displayName: string };
  };
  equipment: WorkOrderEquipment | null;
  version: number;
}

export interface MaterialLine {
  quantity: string;
  description: string;
}

export interface ChecklistItem {
  id: string;
  position: number;
  label: string;
  required: boolean;
  done: boolean;
  note: string | null;
  doneBy: Person | null;
  doneAt: string | null;
}

export type WorkOrderEventKind =
  'CREATED' | 'STATUS_CHANGED' | 'ASSIGNMENT_CHANGED' | 'SCHEDULE_CHANGED' | 'EQUIPMENT_CHANGED';

export interface ScheduleSnapshot {
  scheduledDate: string;
  windowStart: string | null;
  windowEnd: string | null;
}

export interface WorkOrderEvent {
  id: string;
  kind: WorkOrderEventKind;
  fromStatus: WorkOrderStatus | null;
  toStatus: WorkOrderStatus | null;
  reason: string | null;
  changes: { from: unknown; to: unknown } | null;
  actor: Person;
  createdAt: string;
}

export interface WorkOrder extends Omit<WorkOrderSummary, 'site' | 'equipment'> {
  site: {
    id: string;
    name: string | null;
    streetAddress: string;
    addressDetails: string | null;
    locality: string;
    province: string | null;
    postalCode: string | null;
    accessNotes: string | null;
    customer: {
      id: string;
      displayName: string;
      contactName: string | null;
      contactPhone: string | null;
    };
  };
  equipment:
    (WorkOrderEquipment & { serialNumber: string | null; capacity: Capacity | null }) | null;
  resultSummary: string | null;
  materials: MaterialLine[];
  startedAt: string | null;
  createdBy: Person;
  createdAt: string;
  updatedAt: string;
  checklist: ChecklistItem[];
  /** Del más viejo al más nuevo. */
  events: WorkOrderEvent[];
  allowedTransitions: { to: WorkOrderStatus; requiresReason: boolean }[];
  /** El mantenimiento sugerido que la originó (Hito 4). */
  fromMaintenancePlan: { id: string; dueOn: string } | null;
  /** El mantenimiento abierto del equipo: al finalizar, una fecha nueva lo reemplaza. */
  nextMaintenance: { id: string; dueOn: string } | null;
}

/** Una intervención en el historial de un equipo (`GET /equipment/:id/history`). */
export interface EquipmentHistoryItem extends WorkOrderBase {
  resultSummary: string | null;
  materials: MaterialLine[];
}

/** Cuerpos de la API. */
export interface ScheduleInput {
  scheduledDate: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  assigneeId: string | null;
}

export interface CreateWorkOrderInput extends ScheduleInput {
  customerSiteId: string;
  equipmentId: string | null;
  serviceType: ServiceType;
  priority: Priority;
  description: string;
}

export const OPEN_STATUSES: readonly WorkOrderStatus[] = [
  'DRAFT',
  'SCHEDULED',
  'IN_PROGRESS',
  'ON_HOLD',
  'WAITING_APPROVAL',
];

/** Estados que ocupan el día de un técnico. */
export const BUSY_STATUSES: readonly WorkOrderStatus[] = [
  'SCHEDULED',
  'IN_PROGRESS',
  'ON_HOLD',
  'WAITING_APPROVAL',
];

export function isClosed(status: WorkOrderStatus): boolean {
  return status === 'COMPLETED' || status === 'CANCELLED';
}

/**
 * Estados del diseño: cada uno con ícono y forma propios, para que no se
 * distingan solo por el color (borde punteado = sin agendar, relleno = en curso).
 */
export const STATUS: Record<WorkOrderStatus, { label: string; icon: IconName; classes: string }> = {
  DRAFT: {
    label: 'Sin agendar',
    icon: 'dashed',
    classes: 'border-[1.5px] border-dashed border-muted bg-surface text-ink-soft',
  },
  SCHEDULED: {
    label: 'Agendada',
    icon: 'calendar',
    classes: 'border border-info-line bg-info-bg text-info',
  },
  IN_PROGRESS: {
    label: 'En curso',
    icon: 'play',
    classes: 'border border-info bg-info text-white',
  },
  ON_HOLD: {
    label: 'En pausa',
    icon: 'pause',
    classes: 'border border-warning-line bg-warning-bg text-warning',
  },
  WAITING_APPROVAL: {
    label: 'Espera aprobación',
    icon: 'ask',
    classes: 'border-[1.5px] border-warning bg-surface text-warning',
  },
  COMPLETED: {
    label: 'Finalizada',
    icon: 'check',
    classes: 'border border-success-line bg-success-bg text-success',
  },
  CANCELLED: {
    label: 'Cancelada',
    icon: 'ban',
    classes: 'border border-surface-muted bg-surface-muted text-muted',
  },
};

export const STATUS_ORDER: readonly WorkOrderStatus[] = Object.keys(STATUS) as WorkOrderStatus[];

export function isStatus(value: unknown): value is WorkOrderStatus {
  return typeof value === 'string' && value in STATUS;
}

export const SERVICES: readonly { value: ServiceType; label: string }[] = [
  { value: 'INSTALLATION', label: 'Instalación' },
  { value: 'PREVENTIVE_MAINTENANCE', label: 'Mantenimiento preventivo' },
  { value: 'REPAIR', label: 'Reparación' },
  { value: 'INSPECTION', label: 'Revisión' },
  { value: 'OTHER', label: 'Otro' },
];

export function serviceLabel(type: ServiceType): string {
  return SERVICES.find((s) => s.value === type)?.label ?? 'Otro';
}

export const PRIORITIES: readonly { value: Priority; label: string }[] = [
  { value: 'LOW', label: 'Baja' },
  { value: 'NORMAL', label: 'Normal' },
  { value: 'HIGH', label: 'Alta' },
  { value: 'URGENT', label: 'Urgente' },
];

/**
 * Pasos que va a seguir el técnico, para mostrarlos al cargar la orden. La
 * API copia su propia plantilla al crearla (`checklist-templates.ts`): si
 * cambia allá, hay que cambiarla acá.
 */
const CLOSING = [
  { label: 'Probar el funcionamiento con el cliente presente', required: true },
  { label: 'Dejar el lugar limpio', required: true },
];
export const CHECKLIST_PREVIEW: Record<
  ServiceType,
  readonly { label: string; required: boolean }[]
> = {
  INSTALLATION: [
    { label: 'Confirmar con el cliente la ubicación de las unidades', required: true },
    { label: 'Fijar soportes y unidades', required: true },
    { label: 'Conectar cañerías, desagüe y cableado', required: true },
    { label: 'Verificar ausencia de pérdidas', required: true },
    { label: 'Registrar marca, modelo y número de serie del equipo', required: false },
    ...CLOSING,
  ],
  PREVENTIVE_MAINTENANCE: [
    { label: 'Limpiar filtros', required: true },
    { label: 'Limpiar serpentinas y bandeja de condensado', required: true },
    { label: 'Verificar desagüe', required: true },
    { label: 'Revisar conexiones eléctricas', required: true },
    { label: 'Medir temperatura de salida del aire', required: false },
    ...CLOSING,
  ],
  REPAIR: [
    { label: 'Verificar la falla informada', required: true },
    { label: 'Identificar la causa', required: true },
    { label: 'Reparar o reemplazar la pieza', required: true },
    { label: 'Anotar repuestos usados en materiales', required: false },
    ...CLOSING,
  ],
  INSPECTION: [
    { label: 'Revisar el estado general del equipo', required: true },
    { label: 'Verificar funcionamiento en frío y calor', required: false },
    { label: 'Anotar hallazgos y recomendaciones', required: true },
  ],
  OTHER: [{ label: 'Describir el trabajo realizado en el resultado', required: true }],
};

// ---------------------------------------------------------------------------
// Fechas: siempre en la zona horaria de la empresa (YYYY-MM-DD).
// ---------------------------------------------------------------------------

/** Día de hoy en la zona de la empresa. */
export function todayIn(timeZone: string | undefined, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function utc(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

export function addDays(date: string, days: number): string {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000);
}

const WEEKDAY_SHORT = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const WEEKDAY_LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTH_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];
const MONTH_LONG = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** «jue 17 dic» */
export function dayShort(date: string): string {
  const d = utc(date);
  return `${WEEKDAY_SHORT[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]}`;
}

/** «jueves 17 de diciembre» */
export function dayLong(date: string): string {
  const d = utc(date);
  return `${WEEKDAY_LONG[d.getUTCDay()]} ${d.getUTCDate()} de ${MONTH_LONG[d.getUTCMonth()]}`;
}

/** «Hoy», «Mañana», «Ayer» o «Jue 17 dic». */
export function relativeDay(date: string, today: string): string {
  const n = daysBetween(today, date);
  if (n === 0) return 'Hoy';
  if (n === 1) return 'Mañana';
  if (n === -1) return 'Ayer';
  return capitalize(dayShort(date));
}

/** «09:00» → «9», «08:30» → «8:30». */
export function hour(time: string): string {
  const [h, m] = time.split(':');
  return m === '00' ? String(Number(h)) : `${Number(h)}:${m}`;
}

/** «9 a 11 h», «Desde las 9 h», «Hasta las 11 h» o «Sin horario». */
export function windowText(start: string | null, end: string | null): string {
  if (start && end) return `${hour(start)} a ${hour(end)} h`;
  if (start) return `Desde las ${hour(start)} h`;
  if (end) return `Hasta las ${hour(end)} h`;
  return 'Sin horario';
}

/** «Hoy, 9 a 11 h», «Mañana, sin horario» o «Sin fecha». */
export function whenText(
  o: Pick<WorkOrderBase, 'scheduledDate' | 'windowStart' | 'windowEnd'>,
  today: string,
): string {
  if (!o.scheduledDate) return 'Sin fecha';
  const window =
    o.windowStart || o.windowEnd ? windowText(o.windowStart, o.windowEnd) : 'sin horario';
  return `${relativeDay(o.scheduledDate, today)}, ${window}`;
}

/** «#0042» */
export function orderNumber(n: number): string {
  return `#${String(n).padStart(4, '0')}`;
}

/** Hora y día de un momento («hoy, 9:40», «lun 14 dic, 9:15»). */
export function momentText(iso: string, timeZone: string | undefined, today: string): string {
  const at = new Date(iso);
  const day = todayIn(timeZone, at);
  const time = new Intl.DateTimeFormat('es-AR', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(at)
    .replace(/^0(?=\d)/, '');
  const n = daysBetween(today, day);
  const label = n === 0 ? 'hoy' : n === -1 ? 'ayer' : dayShort(day);
  return `${label}, ${time}`;
}

/** Los dos horarios se pisan (horas «HH:MM», el fin es exclusivo). */
export function overlaps(
  a: { windowStart: string | null; windowEnd: string | null },
  b: { windowStart: string | null; windowEnd: string | null },
): boolean {
  if (!a.windowStart || !a.windowEnd || !b.windowStart || !b.windowEnd) return false;
  return a.windowStart < b.windowEnd && b.windowStart < a.windowEnd;
}

/** «Split Surrey» o «Equipo por identificar». */
export function orderEquipment(e: WorkOrderEquipment | null): string {
  return e ? equipmentTitle(e) : 'Equipo por identificar';
}

/** «Casa, CABA» (nombre de la sede y localidad) o solo la localidad. */
export function sitePlace(site: { name: string | null; locality: string }): string {
  return site.name ? `${site.name}, ${site.locality}` : site.locality;
}

// ---------------------------------------------------------------------------
// Historial: los eventos de un mismo cambio (estado + agenda + técnico) van
// juntos, con una frase para cada uno.
// ---------------------------------------------------------------------------

export interface HistoryEntry {
  id: string;
  title: string;
  details: string[];
  reason: string | null;
  status: WorkOrderStatus | null;
  actor: string;
  at: string;
}

function statusTitle(e: WorkOrderEvent): string {
  const from = e.fromStatus;
  switch (e.toStatus) {
    case 'SCHEDULED':
      return from === 'DRAFT' ? 'Agendó la visita' : 'Reagendó la visita';
    case 'IN_PROGRESS':
      if (from === 'ON_HOLD') return 'Retomó la visita';
      if (from === 'WAITING_APPROVAL') return 'El cliente aprobó. Sigue el trabajo';
      return 'Empezó la visita';
    case 'ON_HOLD':
      return 'Puso la visita en pausa';
    case 'WAITING_APPROVAL':
      return 'Pidió la aprobación del cliente';
    case 'COMPLETED':
      return 'Finalizó la orden';
    case 'CANCELLED':
      return 'Canceló la orden';
    case 'DRAFT':
      return 'Quitó la visita de la agenda';
    default:
      return 'Cambió el estado';
  }
}

function scheduleLine(s: ScheduleSnapshot): string {
  const window = s.windowStart || s.windowEnd ? `, ${windowText(s.windowStart, s.windowEnd)}` : '';
  return `${capitalize(dayShort(s.scheduledDate))}${window}`;
}

function changeDetail(e: WorkOrderEvent): string | null {
  const from = e.changes?.from ?? null;
  const to = e.changes?.to ?? null;
  if (e.kind === 'SCHEDULE_CHANGED') {
    if (!to) return 'Sin fecha';
    const line = scheduleLine(to as ScheduleSnapshot);
    return from ? `Fecha: ${scheduleLine(from as ScheduleSnapshot)} → ${line}` : `Fecha: ${line}`;
  }
  if (e.kind === 'ASSIGNMENT_CHANGED') {
    if (!to) return 'Sin técnico';
    const name = (to as Person).displayName;
    return from ? `Técnico: ${(from as Person).displayName} → ${name}` : `Técnico: ${name}`;
  }
  if (e.kind === 'EQUIPMENT_CHANGED') {
    return to ? `Equipo: ${equipmentTitle(to as WorkOrderEquipment)}` : 'Equipo: por identificar';
  }
  return null;
}

function soloTitle(e: WorkOrderEvent): string {
  if (e.kind === 'SCHEDULE_CHANGED') return e.changes?.from ? 'Reprogramó la visita' : 'Puso fecha';
  if (e.kind === 'ASSIGNMENT_CHANGED')
    return e.changes?.from && e.changes.to ? 'Reasignó la visita' : 'Cambió el técnico';
  if (e.kind === 'EQUIPMENT_CHANGED')
    return e.changes?.from ? 'Cambió el equipo' : 'Identificó el equipo';
  return 'Cambió la orden';
}

/** Historial del más nuevo al más viejo, agrupando lo que pasó en un mismo cambio. */
export function historyEntries(
  events: readonly WorkOrderEvent[],
  timeZone: string | undefined,
  today: string,
): HistoryEntry[] {
  const groups: WorkOrderEvent[][] = [];
  for (const e of events) {
    const last = groups[groups.length - 1];
    const head = last?.[0];
    if (head && head.createdAt === e.createdAt && head.actor.id === e.actor.id) last.push(e);
    else groups.push([e]);
  }
  return groups
    .map((group) => {
      const created = group.find((e) => e.kind === 'CREATED');
      const status = group.find((e) => e.kind === 'STATUS_CHANGED');
      const main = created ?? status;
      const title = created
        ? created.toStatus === 'SCHEDULED'
          ? 'Creó y agendó la orden'
          : 'Creó la orden, sin agendar'
        : status
          ? statusTitle(status)
          : soloTitle(group[0]!);
      const details =
        main?.toStatus === 'DRAFT' || main?.toStatus === 'CANCELLED'
          ? []
          : group.map(changeDetail).filter((d): d is string => !!d);
      return {
        id: group[0]!.id,
        title,
        details,
        reason: group.find((e) => e.reason)?.reason ?? null,
        status: main?.toStatus ?? null,
        actor: group[0]!.actor.displayName,
        at: momentText(group[0]!.createdAt, timeZone, today),
      };
    })
    .reverse();
}

/** Último cambio de estado, para «En pausa desde …». */
export function lastStatusEvent(order: WorkOrder): WorkOrderEvent | null {
  for (let i = order.events.length - 1; i >= 0; i--) {
    const e = order.events[i]!;
    if (e.toStatus) return e;
  }
  return null;
}
