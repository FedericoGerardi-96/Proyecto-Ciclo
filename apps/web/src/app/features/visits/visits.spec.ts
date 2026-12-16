import { visitSummary } from './test-data';
import { byDay, groupVisits, mapsHref, materialsToSave, pauseText } from './visits';

describe('visitas: helpers', () => {
  it('arma Hoy: en curso de cualquier día, agendadas de hoy, frenadas, pendientes y próximas', () => {
    const items = [
      visitSummary({ id: 'later', scheduledDate: '2026-12-13', windowStart: '14:00' }),
      visitSummary({ id: 'first', scheduledDate: '2026-12-13', windowStart: '09:00' }),
      visitSummary({ id: 'working', status: 'IN_PROGRESS', scheduledDate: '2026-12-12' }),
      visitSummary({ id: 'paused', status: 'ON_HOLD', scheduledDate: '2026-12-13' }),
      visitSummary({ id: 'old', status: 'WAITING_APPROVAL', scheduledDate: '2026-12-10' }),
      visitSummary({ id: 'tomorrow', scheduledDate: '2026-12-14' }),
    ];
    const g = groupVisits(items, '2026-12-13');
    const ids = (list: { id: string }[]) => list.map((v) => v.id);
    expect(ids(g.inProgress)).toEqual(['working']);
    expect(ids(g.scheduled)).toEqual(['first', 'later']);
    expect(ids(g.stopped)).toEqual(['paused']);
    expect(ids(g.pending)).toEqual(['old']);
    expect(ids(g.upcoming)).toEqual(['tomorrow']);
  });

  it('agrupa las próximas por día', () => {
    const days = byDay([
      visitSummary({ id: 'a', scheduledDate: '2026-12-14' }),
      visitSummary({ id: 'b', scheduledDate: '2026-12-14' }),
      visitSummary({ id: 'c', scheduledDate: '2026-12-16' }),
    ]);
    expect(days.map((d) => [d.date, d.items.length])).toEqual([
      ['2026-12-14', 2],
      ['2026-12-16', 1],
    ]);
  });

  it('arma el motivo de la pausa', () => {
    expect(pauseText('Falta un repuesto', ' el capacitor ')).toBe(
      'Falta un repuesto: el capacitor',
    );
    expect(pauseText('No había nadie', '')).toBe('No había nadie.');
    expect(pauseText('Otro', 'Llovía y no se podía subir al techo')).toBe(
      'Llovía y no se podía subir al techo',
    );
  });

  it('limpia los materiales antes de guardarlos', () => {
    expect(
      materialsToSave([
        { quantity: '', description: ' Cinta ' },
        { quantity: '2', description: '   ' },
        { quantity: ' 3 ', description: 'Filtro' },
      ]),
    ).toEqual([
      { quantity: '1', description: 'Cinta' },
      { quantity: '3', description: 'Filtro' },
    ]);
  });

  it('arma el link a Google Maps con la dirección', () => {
    expect(
      mapsHref({ streetAddress: 'Av. Mitre 845', locality: 'Avellaneda', province: null }),
    ).toBe(
      'https://www.google.com/maps/search/?api=1&query=Av.%20Mitre%20845%2C%20Avellaneda%2C%20Argentina',
    );
  });
});
