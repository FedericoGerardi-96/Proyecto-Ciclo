import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { HEX_COLOR_PATTERN } from '../brand-color.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** En campos opcionales, un texto vacío significa "borrar el dato". */
const trimToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

/**
 * Actualización parcial de la identidad de la empresa (HU-01).
 * Campo ausente = sin cambios. `null` borra los datos de contacto opcionales.
 * El slug no se puede cambiar: es parte de las URLs ya compartidas.
 */
export class UpdateTenantSettingsDto {
  @ApiPropertyOptional({ example: 'ClimaSur Servicios', maxLength: 120 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ example: '#0F766E', description: 'Color principal en formato #RRGGBB' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Matches(HEX_COLOR_PATTERN, { message: 'primaryColor debe tener el formato #RRGGBB' })
  primaryColor?: string;

  @ApiPropertyOptional({ example: 'contacto@climasur.com.ar', nullable: true })
  @IsOptional()
  @Transform(trimToNull)
  @IsEmail()
  @MaxLength(254)
  contactEmail?: string | null;

  @ApiPropertyOptional({ example: '+54 9 11 5555-1234', nullable: true })
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(40)
  @Matches(/^[0-9+()\-\s]{6,40}$/, { message: 'contactPhone solo admite dígitos, espacios y + ( ) -' })
  contactPhone?: string | null;
}

export class TenantSettingsResponse {
  @ApiProperty({ example: '#0F766E' }) primaryColor: string;
  @ApiProperty({ example: '#FFFFFF', description: 'Color de texto legible sobre primaryColor (calculado)' })
  primaryContrastColor: string;
  @ApiProperty({ nullable: true, type: String }) contactEmail: string | null;
  @ApiProperty({ nullable: true, type: String }) contactPhone: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Versión del logo (cambia con cada imagen) o null si no hay. La imagen: GET /tenants/current/logo',
  })
  logoVersion: string | null;
}

export class CurrentTenantResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() slug: string;
  @ApiProperty({ example: 'America/Argentina/Buenos_Aires' }) timezone: string;
  @ApiProperty({ type: TenantSettingsResponse }) settings: TenantSettingsResponse;
  @ApiProperty({ enum: ['OWNER', 'COORDINATOR', 'TECHNICIAN'], description: 'Tu rol en esta empresa' })
  role: 'OWNER' | 'COORDINATOR' | 'TECHNICIAN';
}

export class TenantMemberUserResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() displayName: string;
  @ApiProperty() email: string;
}

export class TenantMemberResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: ['OWNER', 'COORDINATOR', 'TECHNICIAN'] }) role: 'OWNER' | 'COORDINATOR' | 'TECHNICIAN';
  @ApiProperty({ enum: ['ACTIVE', 'DISABLED'] }) status: 'ACTIVE' | 'DISABLED';
  @ApiProperty({ type: TenantMemberUserResponse }) user: TenantMemberUserResponse;
}

/** Quitar (DISABLED) o devolver (ACTIVE) el acceso de un miembro a la empresa. */
export class UpdateMemberDto {
  @ApiProperty({ enum: ['ACTIVE', 'DISABLED'] })
  @IsIn(['ACTIVE', 'DISABLED'], { message: 'status debe ser ACTIVE o DISABLED' })
  status: 'ACTIVE' | 'DISABLED';
}
