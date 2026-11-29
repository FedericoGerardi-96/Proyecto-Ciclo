import { ValidationPipe, type ValidationError } from '@nestjs/common';
import { ValidationFailedException } from './http-exception.filter.js';

/** Aplana errores (incluidos anidados) a `{ "campo.subcampo": ["mensaje", ...] }`. */
export function flattenValidationErrors(
  errors: ValidationError[],
  parentPath = '',
): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const error of errors) {
    const path = parentPath ? `${parentPath}.${error.property}` : error.property;
    if (error.constraints) {
      result[path] = Object.values(error.constraints);
    }
    if (error.children?.length) {
      Object.assign(result, flattenValidationErrors(error.children, path));
    }
  }
  return result;
}

/**
 * Validación global de entrada:
 * - `whitelist` + `forbidNonWhitelisted`: rechaza campos no declarados en el DTO
 *   (evita, por ejemplo, que alguien envíe `tenantId` o `role` de contrabando).
 * - `transform`: convierte al tipo del DTO.
 * - Nunca devolvemos el valor recibido en el error.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    validationError: { target: false, value: false },
    exceptionFactory: (errors) =>
      new ValidationFailedException(flattenValidationErrors(errors)),
  });
}
