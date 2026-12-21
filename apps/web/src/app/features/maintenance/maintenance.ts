import type { IconName } from '../../shared/ui/icon';
import { type CustomerType, equipmentTitle, equipmentType } from '../business/business';
import {
  daysBetween,
  orderNumber,
  type Person,
  type Priority,
  type WorkOrderEquipment,
  type WorkOrderStatus,
  whenText,
} from '../work-orders/work-orders';

/** Próximo mantenimiento (API `/maintenance-plans`, Hito 4). */

export type MaintenanceStatus = 'PENDING' | 'CONTACTED' | 'CONFIRMED' | 'DISMISSED';
export type MaintenanceTiming = 'OVERDUE' | 'UPCOMING' | 'LATER';
export type ContactChannel = 'WHATSAPP' | 'PHONE' | 'OTHER';
export type ContactOutcome = 'NO_ANSWER' | 'CALL_BACK' | 'CONFIRMED' | 'DECLINED';
export type MaintenanceView = 'TO_CONTACT' | 'LATER' | 'CONFIRMED' | 'DISMISSED';

export interface MaintenanceContact {
  id: string;
  channel: ContactChannel;
  outcome: ContactOutcome;
  contactedAt: string;
  note: string | null;
  contactedBy: Person;
}

/** Una orden vinculada: la creada al confirmar, o una abierta del equipo. */
export interface PlanWorkOrder {
  id: string;
  number: number;
  status: WorkOrderStatus;
  scheduledDate: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  assignee: Person | null;
}

export interface MaintenancePlan {
  id: string;
  status: MaintenanceStatus;
  dueOn: string;
  intervalMonths: number | null;
  /** Calculado con el día de la empresa; null si está confirmado o descartado. */
  timing: MaintenanceTiming | null;
  daysUntil: number | null;
  note: string | null;
  equipment: WorkOrderEquipment;
  /** La visita al final de la cual se sugirió; null = cargado a mano. */
  sourceWorkOrder: { id: string; number: number } | null;
  createdBy: Person;
  createdAt: string;
  confirmedWorkOrder: PlanWorkOrder | null;
  dismissReason: string | null;
  closedAt: string | null;
  closedBy: Person | null;
  lastContact: MaintenanceContact | null;
  /** Solo en planes abiertos: el equipo ya tiene una orden sin cerrar. */
  openWorkOrder: PlanWorkOrder | null;
  allowedActions: string[];
  version: number;
}

export interface MaintenancePlanDetail extends MaintenancePlan {
  /** Del más nuevo al más viejo. */
  contacts: MaintenanceContact[];
}

export interface MaintenanceGroup {
  site: {
    id: string;
    name: string | null;
    streetAddress: string;
    addressDetails: string | null;
    locality: string;
  };
  customer: {
    id: string;
    type: CustomerType;
    displayName: string;
    contactName: string | null;
    contactPhone: string | null;
  };
  /** Los de esta pestaña, por fecha. */
  plans: MaintenancePlan[];
  /** Otros abiertos de la sede, para ofrecer en la misma visita. */
  offer: MaintenancePlan[];
  lastContact: MaintenanceContact | null;
  /** Hubo un contacto en los últimos 3 días. */
  recentContact: boolean;
}

export interface MaintenanceCounts {
  toContact: number;
  toContactOverdue: number;
  later: number;
  confirmed: number;
  dismissed: number;
}

export interface MaintenanceNext {
  dueOn: string;
  equipment: WorkOrderEquipment;
  customerName: string;
}

export interface MaintenanceList {
  today: string;
  counts: MaintenanceCounts;
  items: MaintenanceGroup[];
  page: number;
  pageSize: number;
  /** Grupos (sedes). */
  total: number;
  /** Equipos. */
  plansTotal: number;
  nextLater: MaintenanceNext | null;
}

export interface EquipmentMaintenance {
  current: MaintenancePlanDetail | null;
  previous: MaintenancePlan[];
}

/** Cuerpos de la API. */
export interface PlanRef {
  id: string;
  version: number;
}

export interface ContactInput {
  channel: ContactChannel;
  contactedAt?: string;
  note?: string | null;
}

export interface ConfirmInput {
  plans: PlanRef[];
  description: string;
  priority?: Priority;
  scheduledDate: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  assigneeId: string | null;
  contact?: ContactInput;
}

/** Al finalizar una visita o desde la ficha del equipo: fecha o en cuántos meses. */
export interface NextMaintenanceInput {
  dueOn?: string;
  intervalMonths?: number;
}

export const planRef = ({ id, version }: MaintenancePlan): PlanRef => ({ id, version });

export function isOpenPlan(status: MaintenanceStatus): boolean {
  return status === 'PENDING' || status === 'CONTACTED';
}

/**
 * Estados del diseño: rectángulos de esquinas suaves (no píldoras, para no
 * confundirse con el estado de una orden) y colores fijos del sistema.
 */
export const MAINTENANCE_STATUS: Record<
  MaintenanceStatus,
  { label: string; icon: IconName; classes: string }
> = {
  PENDING: {
    label: 'Sin contactar',
    icon: 'msg',
    classes: 'border border-muted bg-surface text-ink-soft',
  },
  CONTACTED: {
    label: 'Contactado',
    icon: 'msgDots',
    classes: 'border border-[#c8bdf0] bg-[#f4f1fd] text-[#553c9a]',
  },
  CONFIRMED: {
    label: 'Confirmado',
    icon: 'calCheck',
    classes: 'border border-success bg-success text-white',
  },
  DISMISSED: {
    label: 'Descartado',
    icon: 'archive',
    classes: 'border border-dashed border-line-strong bg-canvas text-[#535c67]',
  },
};

export const CHANNELS: readonly { value: ContactChannel; label: string }[] = [
  { value: 'PHONE', label: 'Teléfono' },
  { value: 'WHATSAPP', label: 'WhatsApp' },
  { value: 'OTHER', label: 'Otro' },
];

export const OUTCOME_LABEL: Record<ContactOutcome, string> = {
  NO_ANSWER: 'No contestó',
  CALL_BACK: 'Volver a llamar',
  CONFIRMED: 'Confirmó',
  DECLINED: 'No quiere',
};

/** Motivos frecuentes para descartar (o «No quiere»). */
export const DISMISS_REASONS = [
  'Ya no tiene el equipo',
  'Lo hace otra empresa',
  'No le interesa',
  'Otro',
] as const;

/** El motivo que se guarda: «Otro» usa solo el texto; el resto suma el detalle si hay. */
export function dismissReason(choice: string, detail: string): string {
  const text = detail.trim();
  if (choice === 'Otro') return text;
  return text ? `${choice}: ${text}` : choice;
}

// ---------------------------------------------------------------------------
// Fechas
// ---------------------------------------------------------------------------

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

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number);
  return [y!, m!, d!];
}

/** Igual que la API: el 31 de enero + 1 mes es el 28 (o 29) de febrero. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = parts(date);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

/** «22 dic», o «27 may 2027» si no es de este año. */
export function planDate(date: string, today: string): string {
  const [y, m, d] = parts(date);
  const year = y === parts(today)[0] ? '' : ` ${y}`;
  return `${d} ${MONTH_SHORT[m - 1]}${year}`;
}

/** «Vencido hace 17 días», «Vencido ayer», «Hoy», «Mañana», «En 5 días»; nada si falta más de 30. */
export function timingText(daysUntil: number | null): string {
  if (daysUntil === null) return '';
  if (daysUntil < -1) return `Vencido hace ${-daysUntil} días`;
  if (daysUntil === -1) return 'Vencido ayer';
  if (daysUntil === 0) return 'Hoy';
  if (daysUntil === 1) return 'Mañana';
  if (daysUntil <= 30) return `En ${daysUntil} días`;
  return '';
}

/** «Sugerido para el 22 dic» (abiertos) o «Era para el 22 dic» (cerrados). */
export function dueText(plan: Pick<MaintenancePlan, 'status' | 'dueOn'>, today: string): string {
  const prefix = isOpenPlan(plan.status) ? 'Sugerido para el' : 'Era para el';
  return `${prefix} ${planDate(plan.dueOn, today)}`;
}

/** «WhatsApp · 15 dic · No contestó · Carlos» */
export function contactText(c: MaintenanceContact, today: string, timeZone?: string): string {
  const day = localDay(c.contactedAt, timeZone);
  const n = daysBetween(today, day);
  const when = n === 0 ? 'hoy' : n === -1 ? 'ayer' : planDate(day, today);
  const channel = CHANNELS.find((x) => x.value === c.channel)?.label ?? 'Otro';
  return `${channel} · ${when} · ${OUTCOME_LABEL[c.outcome]} · ${firstName(c.contactedBy.displayName)}`;
}

/** «Contactado hace 2 días: no contestó (Carlos)», para avisar antes de volver a escribir. */
export function recentContactText(c: MaintenanceContact, today: string, timeZone?: string): string {
  const n = -daysBetween(today, localDay(c.contactedAt, timeZone));
  const when =
    n <= 0 ? 'Contactado hoy' : n === 1 ? 'Contactado ayer' : `Contactado hace ${n} días`;
  return `${when}: ${OUTCOME_LABEL[c.outcome].toLowerCase()} (${firstName(c.contactedBy.displayName)})`;
}

/** «Cargado por Ana Pereyra, cada 3 meses» o «Sugerido por Diego Ruiz al finalizar #0001». */
export function originText(plan: MaintenancePlan): string {
  const who = plan.createdBy.displayName;
  const base = plan.sourceWorkOrder
    ? `Sugerido por ${who} al finalizar ${orderNumber(plan.sourceWorkOrder.number)}`
    : `Cargado por ${who}`;
  return plan.intervalMonths ? `${base}, cada ${plan.intervalMonths} meses` : base;
}

function localDay(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

export function firstName(name: string): string {
  return name.split(' ')[0] ?? name;
}

// ---------------------------------------------------------------------------
// Mensaje sugerido y WhatsApp
// ---------------------------------------------------------------------------

/** Tipos que se nombran en femenino («la bomba de calor»). */
const FEMININE = new Set(['HEAT_PUMP', 'BOILER', 'REFRIGERATION']);

/** Cómo se nombra el equipo al cliente: «el split BGH (living)». */
export function equipmentPhrase(e: WorkOrderEquipment): string {
  const type =
    e.type === 'WINDOW'
      ? 'equipo de ventana'
      : e.type === 'OTHER'
        ? 'equipo'
        : equipmentType(e.type).label.toLowerCase();
  const article = FEMININE.has(e.type) ? 'la' : 'el';
  const brand = e.brand ? ` ${e.brand}` : '';
  const where = e.location ? ` (${e.location.toLowerCase()})` : '';
  return `${article} ${type}${brand}${where}`;
}

/** «a la cámara» / «al split»: el artículo se contrae con «a». */
function toPhrase(phrase: string): string {
  return phrase.startsWith('el ') ? `al ${phrase.slice(3)}` : `a ${phrase}`;
}

function joinAnd(list: string[]): string {
  return list.length <= 1 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} y ${list.at(-1)}`;
}

/**
 * Mensaje amable y corto, firmado por quien escribe: nombra los equipos como
 * los nombra el cliente y termina con una pregunta fácil de contestar. Nunca
 * «obligatorio», «debe» ni «vence la garantía».
 */
export function suggestedMessage(input: {
  contactName: string;
  senderName: string;
  companyName: string;
  /** Los que vencen (van primero). */
  main: readonly MaintenancePlan[];
  /** Los que se ofrecen en la misma visita. */
  extra: readonly MaintenancePlan[];
  today: string;
}): string {
  const base = input.main.length ? input.main : input.extra;
  const rest = input.main.length ? input.extra : [];
  const first = base[0];
  if (!first) return '';
  const many = base.length > 1;
  const [y, m, d] = parts(first.dueOn);
  const overdue = first.dueOn < input.today;
  const part = d <= 10 ? 'principios' : d <= 20 ? 'mediados' : 'fines';
  const year = y === parts(input.today)[0] ? '' : ` de ${y}`;
  const when = overdue
    ? `${many ? 'ya les toca' : 'ya le toca'} el mantenimiento`
    : `${many ? 'les conviene' : 'le conviene'} un mantenimiento para ${part} de ${MONTH_LONG[m - 1]}${year}`;
  const subject = joinAnd(base.map((p) => toPhrase(equipmentPhrase(p.equipment))));
  const also = rest.length
    ? `, y en la misma visita podemos revisar ${joinAnd(rest.map((p) => equipmentPhrase(p.equipment)))}.`
    : '.';
  return (
    `Hola ${firstName(input.contactName)}, ¿cómo estás? Te escribe ${firstName(input.senderName)}, de ${input.companyName}. ` +
    `${subject.charAt(0).toUpperCase()}${subject.slice(1)} ${when}${also}` +
    ' ¿Coordinamos una visita? Decinos qué día te queda cómodo.'
  );
}

/** Link a WhatsApp con el texto listo (Ciclo no manda nada solo). */
export function whatsappUrl(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

/** Nombre de contacto sin la aclaración: «Roberto Díaz (encargado)» → «Roberto Díaz». */
export function contactPerson(customer: MaintenanceGroup['customer']): string {
  return (customer.contactName ?? customer.displayName).replace(/\s*\(.*\)$/, '');
}

/** «Casa · Av. Rivadavia 1234, 3º B, Caballito». */
export function siteLine(g: MaintenanceGroup): string {
  const address = `${g.site.streetAddress}${g.site.addressDetails ? ', ' + g.site.addressDetails : ''}, ${g.site.locality}`;
  return g.site.name ? `${g.site.name} · ${address}` : address;
}

export interface GroupWarning {
  icon: 'msgDots' | 'clip';
  text: string;
}

/**
 * Avisos de un cliente antes de escribirle: alguien lo contactó hace poco, o
 * ya tiene una visita abierta. En la hoja se explica qué pasa con la fecha.
 */
export function groupWarnings(
  g: MaintenanceGroup,
  today: string,
  inSheet: boolean,
  timeZone?: string,
): GroupWarning[] {
  const out: GroupWarning[] = [];
  if (g.recentContact && g.lastContact)
    out.push({ icon: 'msgDots', text: recentContactText(g.lastContact, today, timeZone) });
  const several = g.plans.length > 1;
  for (const p of g.plans) {
    const o = p.openWorkOrder;
    if (!o) continue;
    const when = o.scheduledDate ? whenText(o, today).toLowerCase() : 'sin agendar';
    const which = several ? ` (${equipmentTitle(p.equipment)})` : '';
    const tail = inSheet
      ? `. Si ${o.assignee ? firstName(o.assignee.displayName) : 'el técnico'} sugiere una fecha al terminarla, reemplaza esta.`
      : '';
    out.push({
      icon: 'clip',
      text: `Tiene una visita abierta: ${orderNumber(o.number)}, ${when}${which}${tail}`,
    });
  }
  return out;
}
