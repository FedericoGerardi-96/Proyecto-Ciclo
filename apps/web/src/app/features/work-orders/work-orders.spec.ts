import { carlos, diego } from './test-data';
import {
  historyEntries,
  orderNumber,
  overlaps,
  relativeDay,
  todayIn,
  whenText,
  windowText,
  type WorkOrderEvent,
} from './work-orders';

const TZ = 'America/Argentina/Buenos_Aires';

const event = (over: Partial<WorkOrderEvent>): WorkOrderEvent => ({
  id: 'e',
  kind: 'STATUS_CHANGED',
  fromStatus: null,
  toStatus: null,
  reason: null,
  changes: null,
  actor: carlos,
  createdAt: '2026-12-13T12:00:00.000Z',
  ...over,
});

describe('work-orders (textos y fechas)', () => {
  it('toma el día en la zona de la empresa, no en UTC', () => {
    // 01:30 UTC del 14 son las 22:30 del 13 en Buenos Aires.
    expect(todayIn(TZ, new Date('2026-12-14T01:30:00.000Z'))).toBe('2026-12-13');
  });

  it('escribe horarios y días como el diseño', () => {
    expect(windowText('09:00', '11:00')).toBe('9 a 11 h');
    expect(windowText('08:30', null)).toBe('Desde las 8:30 h');
    expect(windowText(null, null)).toBe('Sin horario');
    expect(relativeDay('2026-12-14', '2026-12-13')).toBe('Mañana');
    expect(relativeDay('2026-12-17', '2026-12-13')).toBe('Jue 17 dic');
    expect(
      whenText({ scheduledDate: '2026-12-13', windowStart: null, windowEnd: null }, '2026-12-13'),
    ).toBe('Hoy, sin horario');
    expect(
      whenText({ scheduledDate: null, windowStart: null, windowEnd: null }, '2026-12-13'),
    ).toBe('Sin fecha');
    expect(orderNumber(42)).toBe('#0042');
  });

  it('detecta horarios que se pisan (el fin no cuenta)', () => {
    const a = { windowStart: '09:00', windowEnd: '11:00' };
    expect(overlaps(a, { windowStart: '10:00', windowEnd: '12:00' })).toBe(true);
    expect(overlaps(a, { windowStart: '11:00', windowEnd: '12:00' })).toBe(false);
    expect(overlaps(a, { windowStart: null, windowEnd: '12:00' })).toBe(false);
  });

  it('agrupa los eventos de un mismo cambio y los muestra del más nuevo al más viejo', () => {
    const at = '2026-12-13T14:00:00.000Z';
    const entries = historyEntries(
      [
        event({
          id: 'a',
          kind: 'CREATED',
          toStatus: 'DRAFT',
          createdAt: '2026-12-12T12:00:00.000Z',
        }),
        event({ id: 'b', fromStatus: 'DRAFT', toStatus: 'SCHEDULED', createdAt: at }),
        event({
          id: 'c',
          kind: 'SCHEDULE_CHANGED',
          changes: {
            from: null,
            to: { scheduledDate: '2026-12-14', windowStart: '09:00', windowEnd: '11:00' },
          },
          createdAt: at,
        }),
        event({
          id: 'd',
          kind: 'ASSIGNMENT_CHANGED',
          changes: { from: null, to: diego },
          createdAt: at,
        }),
        event({
          id: 'e',
          fromStatus: 'SCHEDULED',
          toStatus: 'CANCELLED',
          reason: 'Lo resolvió solo.',
          actor: diego,
        }),
      ],
      TZ,
      '2026-12-13',
    );

    expect(entries.map((e) => e.title)).toEqual([
      'Canceló la orden',
      'Agendó la visita',
      'Creó la orden, sin agendar',
    ]);
    expect(entries[0]!.reason).toBe('Lo resolvió solo.');
    expect(entries[1]!.details).toEqual(['Fecha: Lun 14 dic, 9 a 11 h', 'Técnico: Diego Ruiz']);
    expect(entries[1]!.at).toBe('hoy, 11:00');
    expect(entries[2]!.at).toBe('ayer, 9:00');
  });
});
