import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PASSWORD_MAX, PASSWORD_MIN } from '../../auth/dto/auth.dto.js';
import { MeResponse } from '../../auth/dto/me.response.js';

/** La propiedad de la empresa no se transfiere por invitación (ADR-006). */
export const INVITABLE_ROLES = ['COORDINATOR', 'TECHNICIAN'] as const;
export type InvitableRole = (typeof INVITABLE_ROLES)[number];

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const trimLower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class CreateInvitationDto {
  @ApiProperty({ example: 'diego@climasur.com.ar', maxLength: 254 })
  @Transform(trimLower)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ enum: INVITABLE_ROLES })
  @IsIn(INVITABLE_ROLES, { message: 'role debe ser COORDINATOR o TECHNICIAN' })
  role: InvitableRole;
}

/** El token viaja en el body (nunca en la URL de la API) para no quedar en logs. */
export class InvitationTokenDto {
  @ApiProperty({ description: 'Token del enlace de invitación' })
  @IsString()
  @MaxLength(64)
  token: string;
}

export class AcceptInvitationDto extends InvitationTokenDto {
  @ApiPropertyOptional({
    example: 'Diego Ruiz',
    maxLength: 120,
    description: 'Solo si el email no tiene cuenta',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  displayName?: string;

  @ApiPropertyOptional({
    minLength: PASSWORD_MIN,
    maxLength: PASSWORD_MAX,
    format: 'password',
    description:
      'Contraseña nueva (sin cuenta) o la de la cuenta existente (sin su sesión)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(PASSWORD_MAX)
  password?: string;
}

export class InvitationSenderResponse {
  @ApiProperty() displayName: string;
}

export class InvitationResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() email: string;
  @ApiProperty({ enum: INVITABLE_ROLES }) role: InvitableRole;
  @ApiProperty() expiresAt: Date;
  @ApiProperty({
    description: 'Venció sin aceptarse: hace falta un enlace nuevo',
  })
  expired: boolean;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ type: InvitationSenderResponse })
  invitedBy: InvitationSenderResponse;
}

export class InvitationLinkResponse {
  @ApiProperty({ type: InvitationResponse }) invitation: InvitationResponse;
  @ApiProperty({
    description:
      'Token del enlace. Se muestra una sola vez: la base solo guarda su hash.',
  })
  token: string;
}

export class InvitationTenantResponse {
  @ApiProperty() name: string;
  @ApiProperty() slug: string;
  @ApiProperty({ example: '#0F766E' }) primaryColor: string;
  @ApiProperty({ example: '#FFFFFF' }) primaryContrastColor: string;
}

export class InvitationPreviewResponse {
  @ApiProperty({ type: InvitationTenantResponse })
  tenant: InvitationTenantResponse;
  @ApiProperty() email: string;
  @ApiProperty({ enum: INVITABLE_ROLES }) role: InvitableRole;
  @ApiProperty() invitedBy: string;
  @ApiProperty() expiresAt: Date;
  @ApiProperty({ description: 'El email invitado ya tiene cuenta en Ciclo' })
  accountExists: boolean;
  @ApiProperty({
    description:
      'La sesión actual es la de ese email: se acepta sin contraseña',
  })
  signedInAsInvitee: boolean;
}

export class AcceptInvitationResponse extends MeResponse {
  @ApiProperty({ description: 'Slug de la empresa a la que se sumó' })
  slug: string;
}
