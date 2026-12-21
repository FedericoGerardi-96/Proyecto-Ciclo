import type { ChecklistItem } from '../work-orders/work-orders';
import type { Visit, VisitSummary } from './visits';

/** Solo para specs: visitas de Diego. Hoy es 2026-12-13 (domingo), como en las órdenes. */

export { NOW, TODAY } from '../work-orders/test-data';

export const visitSummary = (over: Partial<VisitSummary> = {}): VisitSummary => ({
  id: 'v1',
  number: 5,
  status: 'SCHEDULED',
  statusReason: null,
  statusChangedAt: '2026-12-10T13:00:00.000Z',
  serviceType: 'REPAIR',
  priority: 'NORMAL',
  description: 'Gotea agua sobre el mostrador.',
  scheduledDate: '2026-12-13',
  windowStart: '09:00',
  windowEnd: '11:00',
  completedAt: null,
  overdue: false,
  site: {
    name: 'Local',
    streetAddress: 'Av. Mitre 845',
    addressDetails: null,
    locality: 'Avellaneda',
    province: 'Buenos Aires',
    postalCode: null,
    accessNotes: 'Abren a las 6.',
    customer: {
      displayName: 'Panadería La Espiga',
      contactName: 'María Gómez',
      contactPhone: '+54 11 5555-0122',
    },
  },
  equipment: {
    id: 'e1',
    type: 'FLOOR_CEILING',
    brand: 'Carrier',
    model: null,
    location: 'Salón de ventas',
  },
  checklistProgress: { done: 0, total: 3, requiredPending: 2 },
  version: 3,
  ...over,
});

export const step = (over: Partial<ChecklistItem> = {}): ChecklistItem => ({
  id: 'c1',
  position: 1,
  label: 'Verificar la falla informada',
  required: true,
  done: false,
  note: null,
  doneBy: null,
  doneAt: null,
  ...over,
});

export const STEPS: ChecklistItem[] = [
  step({ id: 'c1', position: 1, label: 'Verificar la falla informada' }),
  step({ id: 'c2', position: 2, label: 'Reparar o reemplazar la pieza' }),
  step({ id: 'c3', position: 3, label: 'Anotar repuestos usados en materiales', required: false }),
];

export const visit = (over: Partial<Visit> = {}): Visit => {
  const { equipment: _summaryEquipment, ...base } = visitSummary();
  return {
    ...base,
    equipment: {
      id: 'e1',
      type: 'FLOOR_CEILING',
      brand: 'Carrier',
      model: null,
      location: 'Salón de ventas',
      serialNumber: 'DEMO-CAR-0003',
      capacity: { value: 9000, unit: 'FRIGORIAS_H' },
    },
    equipmentHistory: [],
    nextMaintenanceDue: null,
    checklist: STEPS,
    resultSummary: null,
    materials: [],
    startedAt: null,
    allowedTransitions: [{ to: 'IN_PROGRESS', requiresReason: false }],
    ...over,
  };
};

/** En curso: se puede pausar, pedir aprobación o finalizar. */
export const working = (over: Partial<Visit> = {}): Visit =>
  visit({
    status: 'IN_PROGRESS',
    version: 4,
    startedAt: '2026-12-13T12:05:00.000Z',
    allowedTransitions: [
      { to: 'ON_HOLD', requiresReason: true },
      { to: 'WAITING_APPROVAL', requiresReason: true },
      { to: 'COMPLETED', requiresReason: false },
    ],
    ...over,
  });
