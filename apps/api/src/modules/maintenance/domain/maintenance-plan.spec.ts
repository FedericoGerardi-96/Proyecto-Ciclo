import {
  MaintenanceContactOutcome,
  MaintenancePlanStatus,
} from '../../../generated/prisma/enums.js';
import {
  addDays,
  addMonths,
  availablePlanActions,
  checkConfirm,
  checkContact,
  checkContactedAt,
  checkDismiss,
  checkDueDate,
  checkInterval,
  checkReschedule,
  daysBetween,
  isOpenPlan,
  isRecentContact,
  maintenanceTiming,
  resolveDueDate,
  upcomingUntil,
} from './maintenance-plan.js';

const TODAY = '2026-12-17';
const STATUSES = Object.values(MaintenancePlanStatus);
const OPEN: MaintenancePlanStatus[] = ['PENDING', 'CONTACTED'];
const CLOSED: MaintenancePlanStatus[] = ['CONFIRMED', 'DISMISSED'];

describe('fechas de calendario', () => {
  it('cuenta días, también a través de años', () => {
    expect(daysBetween(TODAY, '2026-12-22')).toBe(5);
    expect(daysBetween(TODAY, '2026-11-30')).toBe(-17);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(addDays(TODAY, 30)).toBe('2027-01-16');
  });

  it('suma meses y se queda en el último día si el mes es más corto', () => {
    expect(addMonths(TODAY, 6)).toBe('2027-06-17');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-08-31', 3)).toBe('2026-11-30');
    expect(addMonths('2026-11-27', 12)).toBe('2027-11-27');
  });

  it('rechaza una fecha mal escrita', () => {
    expect(() => addMonths('17/12/2026', 1)).toThrow();
  });
});

describe('vencimiento', () => {
  it('vencido, próximo (hasta 30 días) o más adelante', () => {
    expect(
      maintenanceTiming({ status: 'PENDING', dueOn: '2026-11-30' }, TODAY),
    ).toEqual({ timing: 'OVERDUE', daysUntil: -17 });
    expect(
      maintenanceTiming({ status: 'CONTACTED', dueOn: TODAY }, TODAY),
    ).toEqual({ timing: 'UPCOMING', daysUntil: 0 });
    expect(
      maintenanceTiming({ status: 'PENDING', dueOn: '2027-01-16' }, TODAY),
    ).toEqual({ timing: 'UPCOMING', daysUntil: 30 });
    expect(
      maintenanceTiming({ status: 'PENDING', dueOn: '2027-01-17' }, TODAY),
    ).toEqual({ timing: 'LATER', daysUntil: 31 });
    expect(upcomingUntil(TODAY)).toBe('2027-01-16');
  });

  it.each(CLOSED)('un plan %s no vence', (status) => {
    expect(
      maintenanceTiming({ status, dueOn: '2026-11-30' }, TODAY),
    ).toBeNull();
  });
});

describe('acciones según el estado', () => {
  it.each(STATUSES)('%s', (status) => {
    const open = OPEN.includes(status);
    expect(isOpenPlan(status)).toBe(open);
    expect(availablePlanActions(status)).toEqual(
      open ? ['CONTACT', 'CONFIRM', 'RESCHEDULE', 'DISMISS'] : [],
    );
    expect(checkConfirm(status).ok).toBe(open);
    expect(checkReschedule(status).ok).toBe(open);
    expect(checkDismiss(status, 'Ya no tiene el equipo').ok).toBe(open);
  });

  it('descartar exige motivo', () => {
    expect(checkDismiss('PENDING', '  ')).toEqual({
      ok: false,
      error: 'REASON_REQUIRED',
    });
    expect(checkDismiss('PENDING', null)).toEqual({
      ok: false,
      error: 'REASON_REQUIRED',
    });
  });
});

describe('contactos', () => {
  it.each(OPEN)(
    'desde %s, «no contestó» o «volver a llamar» lo dejan contactado',
    (status) => {
      for (const outcome of ['NO_ANSWER', 'CALL_BACK'] as const) {
        expect(checkContact(status, outcome)).toEqual({
          ok: true,
          status: 'CONTACTED',
        });
      }
    },
  );

  it('«confirmó» y «no quiere» se registran al confirmar o descartar', () => {
    for (const outcome of ['CONFIRMED', 'DECLINED'] as const) {
      expect(checkContact('PENDING', outcome)).toEqual({
        ok: false,
        error: 'OUTCOME_CLOSES_PLAN',
      });
    }
  });

  it.each(CLOSED)('un plan %s no recibe contactos', (status) => {
    for (const outcome of Object.values(MaintenanceContactOutcome)) {
      expect(checkContact(status, outcome)).toEqual({
        ok: false,
        error: 'PLAN_CLOSED',
      });
    }
  });

  it('un contacto no puede ser del futuro (con 5 minutos de margen)', () => {
    const now = new Date('2026-12-17T12:40:00Z');
    expect(checkContactedAt(new Date('2026-12-16T15:00:00Z'), now).ok).toBe(
      true,
    );
    expect(checkContactedAt(new Date('2026-12-17T12:44:00Z'), now).ok).toBe(
      true,
    );
    expect(checkContactedAt(new Date('2026-12-17T12:46:00Z'), now)).toEqual({
      ok: false,
      error: 'CONTACT_IN_FUTURE',
    });
  });

  it('avisa si hubo un contacto en los últimos 3 días', () => {
    const now = new Date('2026-12-17T12:40:00Z');
    expect(isRecentContact(new Date('2026-12-15T09:00:00Z'), now)).toBe(true);
    expect(isRecentContact(new Date('2026-12-14T12:41:00Z'), now)).toBe(true);
    expect(isRecentContact(new Date('2026-12-14T12:39:00Z'), now)).toBe(false);
    expect(isRecentContact(null, now)).toBe(false);
  });
});

describe('fecha e intervalo sugeridos', () => {
  it('intervalo entero de 1 a 60 meses, u omitido', () => {
    expect(checkInterval(undefined).ok).toBe(true);
    expect(checkInterval(null).ok).toBe(true);
    expect(checkInterval(1).ok).toBe(true);
    expect(checkInterval(60).ok).toBe(true);
    for (const months of [0, 61, 2.5, -6]) {
      expect(checkInterval(months)).toEqual({
        ok: false,
        error: 'INTERVAL_OUT_OF_RANGE',
      });
    }
  });

  it('al finalizar una visita, solo fechas futuras', () => {
    const futureOnly = { futureOnly: true };
    expect(checkDueDate('2026-12-18', TODAY, futureOnly).ok).toBe(true);
    expect(checkDueDate(TODAY, TODAY, futureOnly)).toEqual({
      ok: false,
      error: 'DUE_DATE_NOT_FUTURE',
    });
  });

  it('la oficina puede cargar una fecha pasada, hasta un año, y hasta 5 años adelante', () => {
    const office = { futureOnly: false };
    expect(checkDueDate('2026-11-30', TODAY, office).ok).toBe(true);
    expect(checkDueDate('2025-12-17', TODAY, office).ok).toBe(true);
    expect(checkDueDate('2025-12-16', TODAY, office)).toEqual({
      ok: false,
      error: 'DUE_DATE_TOO_EARLY',
    });
    expect(checkDueDate('2031-12-17', TODAY, office).ok).toBe(true);
    expect(checkDueDate('2031-12-18', TODAY, office)).toEqual({
      ok: false,
      error: 'DUE_DATE_TOO_LATE',
    });
  });

  it('la fecha sale de la elegida o del intervalo desde hoy', () => {
    expect(resolveDueDate({ intervalMonths: 6 }, TODAY)).toBe('2027-06-17');
    expect(
      resolveDueDate({ dueOn: '2027-03-01', intervalMonths: 6 }, TODAY),
    ).toBe('2027-03-01');
    expect(resolveDueDate({}, TODAY)).toBeNull();
  });
});
