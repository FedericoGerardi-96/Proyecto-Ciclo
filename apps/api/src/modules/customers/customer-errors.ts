import { NotFoundException } from '@nestjs/common';

/**
 * Inexistente o de otra empresa: misma respuesta (especificación §12), para
 * no revelar qué existe fuera de la empresa activa.
 */
export const customerNotFound = () =>
  new NotFoundException({ code: 'CUSTOMER_NOT_FOUND', message: 'Cliente no encontrado' });

export const siteNotFound = () => new NotFoundException({ code: 'SITE_NOT_FOUND', message: 'Sede no encontrada' });
