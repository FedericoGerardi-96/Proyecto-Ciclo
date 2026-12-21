import {
  addMonths,
  contactText,
  dismissReason,
  dueText,
  equipmentPhrase,
  originText,
  planDate,
  recentContactText,
  suggestedMessage,
  timingText,
  whatsappUrl,
} from './maintenance';
import { nextVisitDate, nextVisitInput } from './maintenance-ui';
import { bghPlan, carlos, surreyPlan } from './test-data';

const TODAY = '2026-12-17';
const TZ = 'America/Argentina/Buenos_Aires';

describe('maintenance (fechas y textos)', () => {
  it('suma meses como la API, sin pasarse de fin de mes', () => {
    expect(addMonths('2026-12-17', 6)).toBe('2027-06-17');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
  });

  it('muestra el año solo si no es el actual', () => {
    expect(planDate('2026-12-22', TODAY)).toBe('22 dic');
    expect(planDate('2027-05-27', TODAY)).toBe('27 may 2027');
  });

  it('marca lo vencido y lo próximo; más de 30 días, nada', () => {
    expect(timingText(-17)).toBe('Vencido hace 17 días');
    expect(timingText(-1)).toBe('Vencido ayer');
    expect(timingText(0)).toBe('Hoy');
    expect(timingText(1)).toBe('Mañana');
    expect(timingText(30)).toBe('En 30 días');
    expect(timingText(31)).toBe('');
    expect(timingText(null)).toBe('');
  });

  it('dice «Era para» cuando ya está cerrado', () => {
    expect(dueText({ status: 'PENDING', dueOn: '2026-12-22' }, TODAY)).toBe(
      'Sugerido para el 22 dic',
    );
    expect(dueText({ status: 'DISMISSED', dueOn: '2026-12-10' }, TODAY)).toBe('Era para el 10 dic');
  });

  it('cuenta de dónde salió la fecha', () => {
    expect(originText(surreyPlan)).toBe('Cargado por Carlos Gómez');
    expect(originText(bghPlan)).toBe('Sugerido por Diego Ruiz al finalizar #0001, cada 6 meses');
  });

  it('resume el contacto con el día de la empresa', () => {
    const contact = {
      id: 'c1',
      channel: 'WHATSAPP' as const,
      outcome: 'NO_ANSWER' as const,
      // 01:00 UTC del 16 = 22:00 del 15 en Buenos Aires.
      contactedAt: '2026-12-16T01:00:00.000Z',
      note: null,
      contactedBy: carlos,
    };
    expect(contactText(contact, TODAY, TZ)).toBe('WhatsApp · 15 dic · No contestó · Carlos');
    expect(recentContactText(contact, TODAY, TZ)).toBe(
      'Contactado hace 2 días: no contestó (Carlos)',
    );
  });

  it('arma el motivo de descarte', () => {
    expect(dismissReason('Lo hace otra empresa', ' ')).toBe('Lo hace otra empresa');
    expect(dismissReason('No le interesa', 'Se muda')).toBe('No le interesa: Se muda');
    expect(dismissReason('Otro', ' Cambia el equipo ')).toBe('Cambia el equipo');
  });
});

describe('mensaje sugerido', () => {
  const base = {
    contactName: 'Juan Pérez',
    senderName: 'Ana Pereyra',
    companyName: 'ClimaSur Servicios',
    today: TODAY,
  };

  it('nombra el equipo como lo nombra el cliente', () => {
    expect(equipmentPhrase(surreyPlan.equipment)).toBe('el split Surrey (dormitorio principal)');
    expect(
      equipmentPhrase({ id: 'x', type: 'REFRIGERATION', brand: null, model: null, location: null }),
    ).toBe('la refrigeración comercial');
  });

  it('próximo: «le conviene…para fines de diciembre» y ofrece el resto', () => {
    expect(suggestedMessage({ ...base, main: [surreyPlan], extra: [bghPlan] })).toBe(
      'Hola Juan, ¿cómo estás? Te escribe Ana, de ClimaSur Servicios. ' +
        'Al split Surrey (dormitorio principal) le conviene un mantenimiento para fines de diciembre, ' +
        'y en la misma visita podemos revisar el split BGH (living). ' +
        '¿Coordinamos una visita? Decinos qué día te queda cómodo.',
    );
  });

  it('vencido: «ya le toca»; varios: «ya les toca»', () => {
    const overdue = { ...surreyPlan, dueOn: '2026-11-30' };
    expect(suggestedMessage({ ...base, main: [overdue], extra: [] })).toContain(
      'Al split Surrey (dormitorio principal) ya le toca el mantenimiento.',
    );
    expect(suggestedMessage({ ...base, main: [overdue, bghPlan], extra: [] })).toContain(
      'y al split BGH (living) ya les toca',
    );
  });

  it('solo lo que se ofrece, si no eligió ninguno de los que vencen', () => {
    expect(suggestedMessage({ ...base, main: [], extra: [bghPlan] })).toContain(
      'Al split BGH (living) le conviene un mantenimiento para fines de mayo de 2027.',
    );
    expect(suggestedMessage({ ...base, main: [], extra: [] })).toBe('');
  });

  it('abre WhatsApp con el número sin símbolos y el texto codificado', () => {
    expect(whatsappUrl('+54 11 5555-0111', 'Hola ¿cómo?')).toBe(
      'https://wa.me/541155550111?text=Hola%20%C2%BFc%C3%B3mo%3F',
    );
  });
});

describe('¿Cuándo conviene volver?', () => {
  it('los atajos van como intervalo; «Otra fecha», como día', () => {
    expect(nextVisitInput({ choice: '', date: '' })).toBeNull();
    expect(nextVisitInput({ choice: '6', date: '' })).toEqual({ intervalMonths: 6 });
    expect(nextVisitInput({ choice: 'otra', date: '' })).toBeNull();
    expect(nextVisitInput({ choice: 'otra', date: '2027-03-15' })).toEqual({ dueOn: '2027-03-15' });
    expect(nextVisitDate({ choice: '3', date: '' }, TODAY)).toBe('2027-03-17');
  });
});
