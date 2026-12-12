import { WorkOrderStatus } from '../../../generated/prisma/enums.js';
import {
  availableTransitions,
  checkTransition,
  isFinal,
  requiresReason,
  type TransitionActor,
  type TransitionSubject,
} from './work-order-status.js';

const STATUSES = Object.values(WorkOrderStatus);

const order = (over: Partial<TransitionSubject> = {}): TransitionSubject => ({
  status: 'IN_PROGRESS',
  scheduledDate: new Date('2026-12-08'),
  assignedMembershipId: 'm-tecnico',
  resultSummary: 'Se limpiaron filtros y se probó el equipo.',
  checklist: [
    { required: true, done: true },
    { required: false, done: false },
  ],
  ...over,
});

/** Tabla completa del plan del Hito 3 (§2): [desde, hacia, quiénes, motivo]. */
const ALLOWED: [
  WorkOrderStatus,
  WorkOrderStatus,
  TransitionActor[],
  boolean,
][] = [
  ['DRAFT', 'SCHEDULED', ['COORDINATION'], false],
  ['DRAFT', 'CANCELLED', ['COORDINATION'], true],
  ['SCHEDULED', 'IN_PROGRESS', ['COORDINATION', 'ASSIGNED_TECHNICIAN'], false],
  ['SCHEDULED', 'DRAFT', ['COORDINATION'], false],
  ['SCHEDULED', 'CANCELLED', ['COORDINATION'], true],
  ['IN_PROGRESS', 'ON_HOLD', ['COORDINATION', 'ASSIGNED_TECHNICIAN'], true],
  [
    'IN_PROGRESS',
    'WAITING_APPROVAL',
    ['COORDINATION', 'ASSIGNED_TECHNICIAN'],
    true,
  ],
  ['IN_PROGRESS', 'COMPLETED', ['COORDINATION', 'ASSIGNED_TECHNICIAN'], false],
  ['IN_PROGRESS', 'CANCELLED', ['COORDINATION'], true],
  ['ON_HOLD', 'IN_PROGRESS', ['COORDINATION', 'ASSIGNED_TECHNICIAN'], false],
  ['ON_HOLD', 'SCHEDULED', ['COORDINATION'], false],
  ['ON_HOLD', 'CANCELLED', ['COORDINATION'], true],
  ['WAITING_APPROVAL', 'IN_PROGRESS', ['COORDINATION'], false],
  ['WAITING_APPROVAL', 'SCHEDULED', ['COORDINATION'], false],
  ['WAITING_APPROVAL', 'CANCELLED', ['COORDINATION'], true],
];

describe('máquina de estados de la orden', () => {
  describe('recorre todos los pares de estados', () => {
    for (const from of STATUSES) {
      for (const to of STATUSES) {
        const rule = ALLOWED.find(([f, t]) => f === from && t === to);
        for (const actor of ['COORDINATION', 'ASSIGNED_TECHNICIAN'] as const) {
          const expected = !rule
            ? 'INVALID_TRANSITION'
            : rule[2].includes(actor)
              ? 'ok'
              : 'NOT_ALLOWED';
          it(`${from} → ${to} (${actor}): ${expected}`, () => {
            const result = checkTransition(
              order({ status: from }),
              to,
              actor,
              'Motivo de prueba',
            );
            expect(result.ok ? 'ok' : result.error).toBe(expected);
          });
        }
      }
    }
  });

  it('pide motivo solo donde corresponde, y no acepta uno en blanco', () => {
    for (const [from, to, actors, reason] of ALLOWED) {
      expect(requiresReason(from, to), `${from} → ${to}`).toBe(reason);
      if (!reason) continue;
      const result = checkTransition(
        order({ status: from }),
        to,
        actors[0]!,
        '   ',
      );
      expect(result).toEqual({ ok: false, error: 'REASON_REQUIRED' });
    }
  });

  it('no deja agendar ni empezar sin fecha y técnico', () => {
    expect(
      checkTransition(
        order({ status: 'DRAFT', scheduledDate: null }),
        'SCHEDULED',
        'COORDINATION',
      ),
    ).toEqual({
      ok: false,
      error: 'SCHEDULE_REQUIRED',
    });
    expect(
      checkTransition(
        order({ status: 'DRAFT', assignedMembershipId: null }),
        'SCHEDULED',
        'COORDINATION',
      ),
    ).toEqual({ ok: false, error: 'SCHEDULE_REQUIRED' });
    expect(
      checkTransition(
        order({ status: 'SCHEDULED', assignedMembershipId: null }),
        'IN_PROGRESS',
        'COORDINATION',
      ),
    ).toEqual({ ok: false, error: 'SCHEDULE_REQUIRED' });
  });

  it('para finalizar exige el checklist obligatorio completo y el resultado', () => {
    const pending = order({ checklist: [{ required: true, done: false }] });
    expect(
      checkTransition(pending, 'COMPLETED', 'ASSIGNED_TECHNICIAN'),
    ).toEqual({
      ok: false,
      error: 'CHECKLIST_INCOMPLETE',
    });
    // Los opcionales sin marcar no frenan el cierre.
    const optionalOnly = order({
      checklist: [{ required: false, done: false }],
    });
    expect(
      checkTransition(optionalOnly, 'COMPLETED', 'ASSIGNED_TECHNICIAN'),
    ).toEqual({ ok: true });

    expect(
      checkTransition(
        order({ resultSummary: ' ' }),
        'COMPLETED',
        'ASSIGNED_TECHNICIAN',
      ),
    ).toEqual({
      ok: false,
      error: 'RESULT_REQUIRED',
    });
  });

  it('una orden finalizada o cancelada no cambia más (sin reapertura)', () => {
    for (const status of ['COMPLETED', 'CANCELLED'] as const) {
      expect(isFinal(status)).toBe(true);
      expect(availableTransitions(status, 'COORDINATION')).toEqual([]);
    }
  });

  it('lista los pasos disponibles para cada actor', () => {
    expect(
      availableTransitions('IN_PROGRESS', 'ASSIGNED_TECHNICIAN').sort(),
    ).toEqual(['COMPLETED', 'ON_HOLD', 'WAITING_APPROVAL'].sort());
    expect(
      availableTransitions('WAITING_APPROVAL', 'ASSIGNED_TECHNICIAN'),
    ).toEqual([]);
    expect(availableTransitions('DRAFT', 'COORDINATION').sort()).toEqual([
      'CANCELLED',
      'SCHEDULED',
    ]);
  });
});
