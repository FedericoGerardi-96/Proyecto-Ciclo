import type { TenantMember } from '../../core/api/api';
import type { Page } from '../business/business';
import type { WorkOrder, WorkOrderSummary } from './work-orders';

/** Solo para specs: órdenes y equipo de la empresa demo. Hoy es 2026-12-13 (domingo). */

export const TODAY = '2026-12-13';
/** Mediodía en Buenos Aires: el mismo día en la zona de la empresa y en UTC. */
export const NOW = new Date('2026-12-13T15:00:00.000Z');

export const MEMBERS: TenantMember[] = [
  {
    id: 'm-owner',
    role: 'OWNER',
    status: 'ACTIVE',
    user: { id: 'u1', displayName: 'Ana Pereyra', email: 'ana@climasur.example' },
  },
  {
    id: 'm-diego',
    role: 'TECHNICIAN',
    status: 'ACTIVE',
    user: { id: 'u2', displayName: 'Diego Ruiz', email: 'diego@climasur.example' },
  },
  {
    id: 'm-lucia',
    role: 'TECHNICIAN',
    status: 'ACTIVE',
    user: { id: 'u3', displayName: 'Lucía Benítez', email: 'lucia@climasur.example' },
  },
  {
    id: 'm-old',
    role: 'TECHNICIAN',
    status: 'DISABLED',
    user: { id: 'u4', displayName: 'Pedro Viejo', email: 'pedro@climasur.example' },
  },
];

export const diego = { id: 'm-diego', displayName: 'Diego Ruiz' };
export const carlos = { id: 'm-carlos', displayName: 'Carlos Gómez' };

export const summary = (over: Partial<WorkOrderSummary> = {}): WorkOrderSummary => ({
  id: 'o1',
  number: 7,
  status: 'SCHEDULED',
  statusReason: null,
  serviceType: 'REPAIR',
  priority: 'NORMAL',
  description: 'No enfría.',
  scheduledDate: TODAY,
  windowStart: '09:00',
  windowEnd: '11:00',
  assignee: diego,
  completedAt: null,
  overdue: false,
  site: {
    id: 's1',
    name: 'Casa',
    streetAddress: 'Av. Cabildo 2150',
    addressDetails: '4° B',
    locality: 'CABA',
    customer: { id: 'c1', displayName: 'Juan Pérez' },
  },
  equipment: { id: 'e1', type: 'SPLIT', brand: 'Surrey', model: null, location: 'Dormitorio' },
  version: 3,
  ...over,
});

export const order = (over: Partial<WorkOrder> = {}): WorkOrder => ({
  ...summary(),
  site: {
    id: 's1',
    name: 'Casa',
    streetAddress: 'Av. Cabildo 2150',
    addressDetails: '4° B',
    locality: 'CABA',
    province: null,
    postalCode: null,
    accessNotes: null,
    customer: {
      id: 'c1',
      displayName: 'Juan Pérez',
      contactName: null,
      contactPhone: '+54 11 5555-0111',
    },
  },
  equipment: {
    id: 'e1',
    type: 'SPLIT',
    brand: 'Surrey',
    model: null,
    location: 'Dormitorio',
    serialNumber: null,
    capacity: null,
  },
  resultSummary: null,
  materials: [],
  startedAt: null,
  createdBy: carlos,
  createdAt: '2026-12-10T13:00:00.000Z',
  updatedAt: '2026-12-10T13:00:00.000Z',
  checklist: [],
  events: [
    {
      id: 'ev1',
      kind: 'CREATED',
      fromStatus: null,
      toStatus: 'SCHEDULED',
      reason: null,
      changes: null,
      actor: carlos,
      createdAt: '2026-12-10T13:00:00.000Z',
    },
  ],
  allowedTransitions: [
    { to: 'DRAFT', requiresReason: false },
    { to: 'IN_PROGRESS', requiresReason: false },
    { to: 'CANCELLED', requiresReason: true },
  ],
  fromMaintenancePlan: null,
  nextMaintenance: null,
  ...over,
});

export const page = <T>(items: T[], total = items.length): Page<T> => ({
  items,
  page: 1,
  pageSize: 20,
  total,
});
