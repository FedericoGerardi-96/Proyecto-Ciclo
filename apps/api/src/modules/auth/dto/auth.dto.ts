import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
  NotContains,
} from 'class-validator';

/** Slug: mismo formato que el CHECK de la base (3 a 40, minúsculas, dígitos y guiones). */
export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

/**
 * Contraseñas según NIST SP 800-63B: largo mínimo, sin reglas de composición.
 * El máximo acota el costo de hashing (evita abuso con entradas enormes).
 */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimLower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class RegisterDto {
  @ApiProperty({ example: 'ClimaSur Servicios', description: 'Nombre comercial de la empresa' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  companyName: string;

  @ApiProperty({ example: 'climasur', description: 'Identificador corto y único (minúsculas, dígitos y guiones)' })
  @Transform(trimLower)
  @IsString()
  @Matches(SLUG_PATTERN, {
    message: 'slug debe tener de 3 a 40 caracteres: minúsculas, dígitos y guiones, sin guion al inicio ni al final',
  })
  @NotContains('--', { message: 'slug no puede contener guiones consecutivos' })
  slug: string;

  @ApiProperty({ example: 'Laura Gómez', description: 'Nombre de la persona propietaria' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  ownerName: string;

  @ApiProperty({ example: 'laura@climasur.com.ar' })
  @Transform(trimLower)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ minLength: PASSWORD_MIN, maxLength: PASSWORD_MAX, format: 'password' })
  @IsString()
  @Length(PASSWORD_MIN, PASSWORD_MAX)
  password: string;
}

export class LoginDto {
  @ApiProperty({ example: 'laura@climasur.com.ar' })
  @Transform(trimLower)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ format: 'password' })
  @IsString()
  @MinLength(1)
  @MaxLength(PASSWORD_MAX)
  password: string;
}
