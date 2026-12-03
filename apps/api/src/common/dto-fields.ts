import { applyDecorators } from '@nestjs/common';
import { ApiProperty, type ApiPropertyOptions, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsEnum, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

/**
 * Decoradores de campos de texto para DTOs de alta y edición. Convención:
 * - Alta: los obligatorios deben venir con contenido.
 * - Edición parcial (PATCH): campo ausente = sin cambios; un obligatorio no
 *   acepta `null` ni vacío; un opcional con `null` o vacío se borra.
 * Los límites coinciden con los CHECK y tipos de la base.
 */

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimToNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);
const present = (_: object, value: unknown) => value !== undefined;

const PHONE_PATTERN = /^[0-9+()\-\s]{6,40}$/;

/** Texto obligatorio en un alta. */
export const RequiredText = (max: number, api: ApiPropertyOptions = {}) =>
  applyDecorators(
    ApiProperty({ maxLength: max, ...api } as ApiPropertyOptions),
    Transform(trim),
    IsString(),
    IsNotEmpty(),
    MaxLength(max),
  );

/** Texto obligatorio en una edición parcial: puede faltar, pero no venir vacío ni `null`. */
export const PatchRequiredText = (max: number, api: ApiPropertyOptions = {}) =>
  applyDecorators(
    ApiPropertyOptional({ maxLength: max, ...api } as ApiPropertyOptions),
    ValidateIf(present),
    Transform(trim),
    IsString(),
    IsNotEmpty(),
    MaxLength(max),
  );

/** Texto opcional: vacío o `null` significa "sin dato". */
export const OptionalText = (max: number, api: ApiPropertyOptions = {}) =>
  applyDecorators(
    ApiPropertyOptional({ maxLength: max, nullable: true, type: String, ...api } as ApiPropertyOptions),
    IsOptional(),
    Transform(trimToNull),
    IsString(),
    MaxLength(max),
  );

/** Teléfono opcional: dígitos, espacios y `+ ( ) -`. */
export const OptionalPhone = () =>
  applyDecorators(
    OptionalText(40, { example: '+54 9 11 5555-1234' }),
    Matches(PHONE_PATTERN, { message: '$property solo admite dígitos, espacios y + ( ) -' }),
  );

/** Email opcional, guardado en minúsculas. */
export const OptionalEmail = () =>
  applyDecorators(
    ApiPropertyOptional({ maxLength: 254, nullable: true, type: String, example: 'contacto@ejemplo.com' }),
    IsOptional(),
    Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() || null : value)),
    IsEmail(),
    MaxLength(254),
  );

/** Enum obligatorio en una edición parcial: puede faltar, pero no venir `null`. */
export const PatchRequiredEnum = (values: Record<string, string>, enumName: string) =>
  applyDecorators(ApiPropertyOptional({ enum: values, enumName }), ValidateIf(present), IsEnum(values));
