import type {
  MaintenanceGroup,
  MaintenanceList,
  MaintenancePlan,
  MaintenancePlanDetail,
} from './maintenance';

/** Solo para specs: mantenimientos de la empresa demo. Hoy es 2026-12-17 (jueves). */

export const TODAY = '2026-12-17';
/** Mediodía en Buenos Aires. */
export const NOW = new Date('2026-12-17T15:00:00.000Z');

export const carlos = { id: 'm-carlos', displayName: 'Carlos Gómez' };
export const diego = { id: 'm-diego', displayName: 'Diego Ruiz' };

export const plan = (over: Partial<MaintenancePlan> = {}): MaintenancePlan => ({
  id: 'p1',
  status: 'PENDING',
  dueOn: '2026-12-22',
  intervalMonths: null,
  timing: 'UPCOMING',
  daysUntil: 5,
  note: null,
  equipment: {
    id: 'e1',
    type: 'SPLIT',
    brand: 'Surrey',
    model: null,
    location: 'Dormitorio principal',
  },
  sourceWorkOrder: null,
  createdBy: carlos,
  createdAt: '2026-12-01T12:00:00.000Z',
  confirmedWorkOrder: null,
  dismissReason: null,
  closedAt: null,
  closedBy: null,
  lastContact: null,
  openWorkOrder: null,
  allowedActions: ['CONTACT', 'CONFIRM', 'RESCHEDULE', 'DISMISS'],
  version: 1,
  ...over,
});

export const surreyPlan = plan();

export const bghPlan = plan({
  id: 'p2',
  dueOn: '2027-05-27',
  intervalMonths: 6,
  timing: 'LATER',
  daysUntil: 161,
  equipment: { id: 'e2', type: 'SPLIT', brand: 'BGH', model: 'Silent Air', location: 'Living' },
  sourceWorkOrder: { id: 'o1', number: 1 },
  createdBy: diego,
});

export const detail = (over: Partial<MaintenancePlanDetail> = {}): MaintenancePlanDetail => ({
  ...plan(),
  contacts: [],
  ...over,
});

export const group = (over: Partial<MaintenanceGroup> = {}): MaintenanceGroup => ({
  site: {
    id: 's1',
    name: 'Casa',
    streetAddress: 'Av. Cabildo 2150',
    addressDetails: '4° B',
    locality: 'CABA',
  },
  customer: {
    id: 'c1',
    type: 'PERSON',
    displayName: 'Juan Pérez',
    contactName: null,
    contactPhone: '+54 11 5555-0111',
  },
  plans: [surreyPlan],
  offer: [bghPlan],
  lastContact: null,
  recentContact: false,
  ...over,
});

export const list = (over: Partial<MaintenanceList> = {}): MaintenanceList => ({
  today: TODAY,
  counts: { toContact: 1, toContactOverdue: 0, later: 1, confirmed: 0, dismissed: 0 },
  items: [group()],
  page: 1,
  pageSize: 20,
  total: 1,
  plansTotal: 1,
  nextLater: null,
  ...over,
});
