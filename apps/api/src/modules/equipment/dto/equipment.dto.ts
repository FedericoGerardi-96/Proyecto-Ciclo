import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsNumber, IsOptional, IsUUID, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { OptionalText, PatchRequiredEnum } from '../../../common/dto-fields.js';
import { PageMeta, PageQueryDto } from '../../../common/pagination.js';
import { CapacityUnit, EquipmentType } from '../../../generated/prisma/enums.js';

/** Capacidad nominal: valor y unidad siempre juntos. No se convierte entre unidades. */
export class CapacityDto {
  @ApiProperty({ example: 3000, minimum: 0.01, description: 'Hasta 2 decimales' })
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0.01)
  @Max(99_999_999.99)
  value: number;

  @ApiProperty({ enum: CapacityUnit, enumName: 'CapacityUnit' })
  @IsEnum(CapacityUnit)
  unit: CapacityUnit;
}

/** Alta de equipo (HU-02): solo la sede y el tipo son obligatorios. */
export class CreateEquipmentDto {
  @ApiProperty({ format: 'uuid', description: 'Sede de la empresa activa donde está instalado' })
  @IsUUID()
  customerSiteId: string;

  @ApiProperty({ enum: EquipmentType, enumName: 'EquipmentType' })
  @IsEnum(EquipmentType)
  type: EquipmentType;

  @OptionalText(60, { example: 'BGH' })
  brand?: string | null;

  @OptionalText(80, { example: 'Silent Air BS30' })
  model?: string | null;

  @OptionalText(80, { description: 'No es único: puede faltar o repetirse' })
  serialNumber?: string | null;

  @ApiPropertyOptional({ type: CapacityDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => CapacityDto)
  capacity?: CapacityDto | null;

  @OptionalText(120, { example: 'Dormitorio principal', description: 'Ubicación dentro de la sede' })
  location?: string | null;

  @OptionalText(2000)
  notes?: string | null;
}

/** Edición parcial. Cambiar `customerSiteId` mueve el equipo a otra sede de la empresa. */
export class UpdateEquipmentDto extends OmitType(CreateEquipmentDto, ['customerSiteId', 'type'] as const) {
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  customerSiteId?: string;

  @PatchRequiredEnum(EquipmentType, 'EquipmentType')
  type?: EquipmentType;
}

/** `GET /equipment`: filtros combinables con la búsqueda y la paginación. */
export class EquipmentListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  siteId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional({ enum: EquipmentType, enumName: 'EquipmentType' })
  @IsOptional()
  @IsEnum(EquipmentType)
  type?: EquipmentType;
}

export class CapacityResponse {
  @ApiProperty({ example: 3000 }) value: number;
  @ApiProperty({ enum: CapacityUnit, enumName: 'CapacityUnit' }) unit: CapacityUnit;
}

export class EquipmentCustomerResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() displayName: string;
}

export class EquipmentSiteResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ nullable: true, type: String }) name: string | null;
  @ApiProperty() streetAddress: string;
  @ApiProperty({ nullable: true, type: String }) addressDetails: string | null;
  @ApiProperty() locality: string;
  @ApiProperty({ type: EquipmentCustomerResponse }) customer: EquipmentCustomerResponse;
}

export class EquipmentSummaryResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: EquipmentType, enumName: 'EquipmentType' }) type: EquipmentType;
  @ApiProperty({ nullable: true, type: String }) brand: string | null;
  @ApiProperty({ nullable: true, type: String }) model: string | null;
  @ApiProperty({ nullable: true, type: String }) serialNumber: string | null;
  @ApiProperty({ nullable: true, type: CapacityResponse }) capacity: CapacityResponse | null;
  @ApiProperty({ nullable: true, type: String }) location: string | null;
  @ApiProperty({ type: EquipmentSiteResponse, description: 'Sede y cliente' }) site: EquipmentSiteResponse;
}

export class EquipmentPageResponse extends PageMeta {
  @ApiProperty({ type: [EquipmentSummaryResponse] }) items: EquipmentSummaryResponse[];
}

/** Ficha del equipo. Su historial de órdenes: `GET /equipment/:id/history`. */
export class EquipmentResponse extends EquipmentSummaryResponse {
  @ApiProperty({ nullable: true, type: String }) notes: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;
}
