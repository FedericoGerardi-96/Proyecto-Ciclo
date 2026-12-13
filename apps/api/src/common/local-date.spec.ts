import {
  dateFromDb,
  dateToDb,
  timeFromDb,
  timeToDb,
  todayIn,
} from './local-date.js';

describe('fechas locales de la empresa', () => {
  it('«hoy» depende de la zona horaria, no de UTC', () => {
    // 23:30 del 17 en Buenos Aires (UTC-3) ya es 18 en UTC.
    const now = new Date('2026-12-18T02:30:00Z');
    expect(todayIn('America/Argentina/Buenos_Aires', now)).toBe('2026-12-17');
    expect(todayIn('UTC', now)).toBe('2026-12-18');
  });

  it('fecha y hora van y vuelven de la base sin correrse', () => {
    expect(dateFromDb(dateToDb('2026-12-17'))).toBe('2026-12-17');
    expect(timeFromDb(timeToDb('08:30'))).toBe('08:30');
    expect(timeFromDb(timeToDb('00:00'))).toBe('00:00');
  });
});
