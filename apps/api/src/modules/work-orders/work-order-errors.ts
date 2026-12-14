import {
  ConflictException,
  ForbiddenException,
  type HttpException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ValidationFailedException } from '../../common/http-exception.filter.js';
import type { TransitionError } from './domain/work-order-status.js';

/** Inexistente o de otra empresa: misma respuesta (especificación §12). */
export const workOrderNotFound = () =>
  new NotFoundException({
    code: 'WORK_ORDER_NOT_FOUND',
    message: 'Orden no encontrada',
  });

/** Otra persona la cambió: hay que releerla antes de decidir de nuevo. */
export const workOrderChanged = () =>
  new ConflictException({
    code: 'WORK_ORDER_CHANGED',
    message: 'La orden cambió mientras la mirabas. Actualizala y revisala.',
  });

/** Finalizada o cancelada (decisión 4: sin reapertura). */
export const workOrderClosed = () =>
  new ConflictException({
    code: 'WORK_ORDER_CLOSED',
    message: 'La orden está cerrada y no se puede modificar',
  });

export const workOrderStarted = () =>
  new ConflictException({
    code: 'WORK_ORDER_STARTED',
    message:
      'La visita ya empezó: no se puede cambiar la sede ni el tipo de servicio',
  });

/** Pasos, resultado y materiales se cargan una vez empezada la visita. */
export const workNotStarted = () =>
  new ConflictException({
    code: 'WORK_NOT_STARTED',
    message: 'Primero hay que empezar la visita',
  });

/** El equipo ya está identificado: lo cambia la oficina. */
export const workOrderHasEquipment = () =>
  new ConflictException({
    code: 'WORK_ORDER_HAS_EQUIPMENT',
    message: 'La orden ya tiene un equipo; para cambiarlo, avisá a la oficina',
  });

export const checklistItemNotFound = () =>
  new NotFoundException({
    code: 'CHECKLIST_ITEM_NOT_FOUND',
    message: 'Ese paso no es de esta orden',
  });

const invalidTransition = () =>
  new ConflictException({
    code: 'INVALID_TRANSITION',
    message: 'La orden no puede pasar a ese estado desde el actual',
  });

/** Traduce el error del dominio a la respuesta HTTP. */
export function transitionException(error: TransitionError): HttpException {
  switch (error) {
    case 'INVALID_TRANSITION':
      return invalidTransition();
    case 'NOT_ALLOWED':
      return new ForbiddenException({
        code: 'TRANSITION_NOT_ALLOWED',
        message: 'Ese cambio lo hace la oficina',
      });
    case 'REASON_REQUIRED':
      return new ValidationFailedException({ reason: ['Escribí el motivo'] });
    case 'SCHEDULE_REQUIRED':
      return new UnprocessableEntityException({
        code: 'SCHEDULE_REQUIRED',
        message: 'Faltan la fecha o el técnico',
      });
    case 'CHECKLIST_INCOMPLETE':
      return new UnprocessableEntityException({
        code: 'CHECKLIST_INCOMPLETE',
        message: 'Faltan pasos obligatorios del checklist',
      });
    case 'RESULT_REQUIRED':
      return new UnprocessableEntityException({
        code: 'RESULT_REQUIRED',
        message: 'Falta escribir el resultado del trabajo',
      });
  }
}
