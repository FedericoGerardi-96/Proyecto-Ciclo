import { HttpErrorResponse } from '@angular/common/http';
import type { IconName } from '../../shared/ui/icon';

/** Respuestas paginadas de la API (`?page=&pageSize=&search=`). */
export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export const PAGE_SIZE = 20;

export type CustomerType = 'PERSON' | 'BUSINESS';

export interface CustomerSummary {
  id: string;
  type: CustomerType;
  displayName: string;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  siteCount: number;
  localities: string[];
}

export interface Site {
  id: string;
  name: string | null;
  streetAddress: string;
  addressDetails: string | null;
  locality: string;
  province: string | null;
  postalCode: string | null;
  accessNotes: string | null;
  equipmentCount: number;
}

export interface Customer extends Omit<CustomerSummary, 'siteCount' | 'localities'> {
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  sites: Site[];
}

export interface SiteDetail extends Site {
  customer: { id: string; type: CustomerType; displayName: string };
}

export type EquipmentType =
  | 'SPLIT'
  | 'MULTI_SPLIT'
  | 'WINDOW'
  | 'PORTABLE'
  | 'FLOOR_CEILING'
  | 'CASSETTE'
  | 'DUCTED'
  | 'ROOFTOP'
  | 'VRF'
  | 'CHILLER'
  | 'HEAT_PUMP'
  | 'BOILER'
  | 'REFRIGERATION'
  | 'OTHER';

export type CapacityUnit = 'FRIGORIAS_H' | 'BTU_H' | 'KW' | 'TR';

export interface Capacity {
  value: number;
  unit: CapacityUnit;
}

export interface EquipmentSummary {
  id: string;
  type: EquipmentType;
  brand: string | null;
  model: string | null;
  serialNumber: string | null;
  capacity: Capacity | null;
  location: string | null;
  site: {
    id: string;
    name: string | null;
    streetAddress: string;
    addressDetails: string | null;
    locality: string;
    customer: { id: string; displayName: string };
  };
}

export interface Equipment extends EquipmentSummary {
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Cuerpos de alta y edición (los opcionales vacíos van como `null`). */
export interface SiteInput {
  name: string | null;
  streetAddress: string;
  addressDetails: string | null;
  locality: string;
  province: string | null;
  postalCode: string | null;
  accessNotes: string | null;
}

export interface CustomerInput {
  type: CustomerType;
  displayName: string;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  notes: string | null;
  site?: SiteInput;
}

export interface EquipmentInput {
  customerSiteId: string;
  type: EquipmentType;
  brand: string | null;
  model: string | null;
  serialNumber: string | null;
  capacity: Capacity | null;
  location: string | null;
  notes: string | null;
}

export const CUSTOMER_TYPES: readonly {
  value: CustomerType;
  label: string;
  hint: string;
  icon: IconName;
}[] = [
  {
    value: 'PERSON',
    label: 'Persona',
    hint: 'Un particular, en su casa o departamento',
    icon: 'user',
  },
  {
    value: 'BUSINESS',
    label: 'Negocio',
    hint: 'Comercio, empresa, consorcio u oficina',
    icon: 'store',
  },
];

export const EQUIPMENT_TYPES: readonly { value: EquipmentType; label: string; icon: IconName }[] = [
  { value: 'SPLIT', label: 'Split', icon: 'ac' },
  { value: 'MULTI_SPLIT', label: 'Multi split', icon: 'ac' },
  { value: 'WINDOW', label: 'De ventana', icon: 'ac' },
  { value: 'PORTABLE', label: 'Portátil', icon: 'ac' },
  { value: 'FLOOR_CEILING', label: 'Piso techo', icon: 'ac' },
  { value: 'CASSETTE', label: 'Cassette', icon: 'ac' },
  { value: 'DUCTED', label: 'Por conductos', icon: 'ac' },
  { value: 'ROOFTOP', label: 'Roof top', icon: 'building' },
  { value: 'VRF', label: 'VRF / VRV', icon: 'building' },
  { value: 'CHILLER', label: 'Chiller', icon: 'building' },
  { value: 'HEAT_PUMP', label: 'Bomba de calor', icon: 'flame' },
  { value: 'BOILER', label: 'Caldera', icon: 'flame' },
  { value: 'REFRIGERATION', label: 'Refrigeración comercial', icon: 'snow' },
  { value: 'OTHER', label: 'Otro', icon: 'box' },
];

export const CAPACITY_UNITS: readonly { value: CapacityUnit; label: string }[] = [
  { value: 'FRIGORIAS_H', label: 'frigorías/h' },
  { value: 'BTU_H', label: 'BTU/h' },
  { value: 'KW', label: 'kW' },
  { value: 'TR', label: 'TR' },
];

export function isEquipmentType(value: unknown): value is EquipmentType {
  return EQUIPMENT_TYPES.some((t) => t.value === value);
}

export function equipmentType(type: EquipmentType): { label: string; icon: IconName } {
  return EQUIPMENT_TYPES.find((t) => t.value === type) ?? { label: 'Otro', icon: 'box' };
}

export function customerTypeLabel(type: CustomerType): string {
  return type === 'PERSON' ? 'Persona' : 'Negocio';
}

export function customerIcon(type: CustomerType): IconName {
  return type === 'PERSON' ? 'user' : 'store';
}

/** «Juan Pérez» y «Panadería La Espiga»: una sede sin nombre se muestra por su calle. */
export function siteTitle(site: Pick<Site, 'name' | 'streetAddress'>): string {
  return site.name || site.streetAddress;
}

/** «Av. Cabildo 2150, 4° B» */
export function addressLine1(site: Pick<Site, 'streetAddress' | 'addressDetails'>): string {
  return site.addressDetails ? `${site.streetAddress}, ${site.addressDetails}` : site.streetAddress;
}

/** «CABA, Buenos Aires · CP C1428» */
export function addressLine2(site: Pick<Site, 'locality' | 'province' | 'postalCode'>): string {
  const place = [site.locality, site.province].filter(Boolean).join(', ');
  return site.postalCode ? `${place} · CP ${site.postalCode}` : place;
}

/** «Av. Cabildo 2150, 4° B, CABA» */
export function shortAddress(
  site: Pick<Site, 'streetAddress' | 'addressDetails' | 'locality'>,
): string {
  return `${addressLine1(site)}, ${site.locality}`;
}

export function brandAndModel(e: Pick<EquipmentSummary, 'brand' | 'model'>): string {
  return [e.brand, e.model].filter(Boolean).join(' ');
}

/** «Split BGH Silent Air» o solo «De ventana» si no tiene datos de placa. */
export function equipmentTitle(e: Pick<EquipmentSummary, 'type' | 'brand' | 'model'>): string {
  const mm = brandAndModel(e);
  return mm ? `${equipmentType(e.type).label} ${mm}` : equipmentType(e.type).label;
}

const NUMBER = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

/** «3.000 frigorías/h», «5,3 kW». */
export function formatCapacity(capacity: Capacity | null): string | null {
  if (!capacity) return null;
  const unit = CAPACITY_UNITS.find((u) => u.value === capacity.unit)?.label ?? capacity.unit;
  return `${NUMBER.format(capacity.value)} ${unit}`;
}

/** Valor de capacidad para editar: «5,3», sin separador de miles. */
export function capacityInput(value: number): string {
  return String(value).replace('.', ',');
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

/** «1 sede», «2 sedes»; «Sin equipos», «1 equipo», «3 equipos». */
export function plural(n: number, one: string, many: string, zero?: string): string {
  if (n === 0 && zero) return zero;
  return `${n} ${n === 1 ? one : many}`;
}

/** Texto opcional de un formulario: vacío → `null`. */
export function optional(value: string): string | null {
  return value.trim() || null;
}

/**
 * La API responde 404 si el registro no existe o es de otra empresa (y 422 si
 * el id no es un UUID): para la pantalla es lo mismo, «no lo encontramos».
 */
export function isNotFound(error: unknown): boolean {
  const http =
    error instanceof HttpErrorResponse ? error : (error as { cause?: unknown } | undefined)?.cause;
  return http instanceof HttpErrorResponse && (http.status === 404 || http.status === 422);
}
