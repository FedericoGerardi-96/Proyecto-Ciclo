import { weekStart } from './dashboard.service.js';

describe('weekStart', () => {
  it('la semana empieza el lunes, también vista desde el domingo', () => {
    expect(weekStart('2026-12-14')).toBe('2026-12-14'); // lunes
    expect(weekStart('2026-12-17')).toBe('2026-12-14'); // jueves
    expect(weekStart('2026-12-20')).toBe('2026-12-14'); // domingo
    expect(weekStart('2027-01-01')).toBe('2026-12-28'); // cruza el año
  });
});
