import {
  ConflictException,
  type HttpException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ValidationFailedException } from '../../common/http-exception.filter.js';
import type { MaintenanceRuleError } from './domain/maintenance-plan.js';

/** Inexistente o de otra empresa: misma respuesta (especificación §12). */
export const planNotFound = () =>
  new NotFoundException({
    code: 'MAINTENANCE_PLAN_NOT_FOUND',
    message: 'Mantenimiento no encontrado',
  });

export const equipmentNotFound = () =>
  new NotFoundException({
    code: 'EQUIPMENT_NOT_FOUND',
    message: 'Equipo no encontrado',
  });

export const siteNotFound = () =>
  new NotFoundException({
    code: 'SITE_NOT_FOUND',
    message: 'Sede no encontrada',
  });

/** Otra persona lo cambió (o lo contactó): hay que releerlo. */
export const planChanged = () =>
  new ConflictException({
    code: 'MAINTENANCE_PLAN_CHANGED',
    message:
      'El mantenimiento cambió mientras lo mirabas. Actualizalo y revisalo.',
  });

/** Un contacto, una confirmación o un descarte son de un cliente en una sede. */
export const plansFromDifferentSites = () =>
  new UnprocessableEntityException({
    code: 'PLANS_FROM_DIFFERENT_SITES',
    message: 'Los mantenimientos tienen que ser de la misma sede',
  });

/** Al finalizar una visita sin equipo no hay a qué sugerirle el próximo. */
export const nextMaintenanceWithoutEquipment = () =>
  new ValidationFailedException({
    nextMaintenance: [
      'La orden no tiene equipo: identificalo antes de sugerir el próximo mantenimiento',
    ],
  });

/** Traduce el error del dominio a la respuesta HTTP. `field` nombra el campo de la fecha. */
export function ruleException(
  error: MaintenanceRuleError,
  field = 'dueOn',
): HttpException {
  switch (error) {
    case 'PLAN_CLOSED':
      return new ConflictException({
        code: 'MAINTENANCE_PLAN_CLOSED',
        message:
          'El mantenimiento ya está confirmado o descartado y no se puede cambiar',
      });
    case 'OUTCOME_CLOSES_PLAN':
      return new ValidationFailedException({
        outcome: [
          '«Confirmó» y «No quiere» se registran al confirmar o descartar',
        ],
      });
    case 'REASON_REQUIRED':
      return new ValidationFailedException({ reason: ['Escribí el motivo'] });
    case 'INTERVAL_OUT_OF_RANGE':
      return new ValidationFailedException({
        intervalMonths: ['Tiene que ser entre 1 y 60 meses'],
      });
    case 'DUE_DATE_NOT_FUTURE':
      return new ValidationFailedException({
        [field]: ['La fecha tiene que ser posterior a hoy'],
      });
    case 'DUE_DATE_TOO_EARLY':
      return new ValidationFailedException({
        [field]: ['La fecha no puede ser de hace más de un año'],
      });
    case 'DUE_DATE_TOO_LATE':
      return new ValidationFailedException({
        [field]: ['La fecha no puede ser dentro de más de cinco años'],
      });
    case 'CONTACT_IN_FUTURE':
      return new ValidationFailedException({
        contactedAt: ['El contacto no puede ser en el futuro'],
      });
  }
}
