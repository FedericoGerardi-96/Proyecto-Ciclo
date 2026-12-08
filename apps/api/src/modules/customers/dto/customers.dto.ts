import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsOptional, ValidateNested } from 'class-validator';
import {
  OptionalEmail,
  OptionalPhone,
  OptionalText,
  PatchRequiredEnum,
  PatchRequiredText,
  RequiredText,
} from '../../../common/dto-fields.js';
import { PageMeta } from '../../../common/pagination.js';
import { CustomerType } from '../../../generated/prisma/enums.js';
import { CreateSiteDto, SiteResponse } from './sites.dto.js';

/** Alta de cliente (persona o negocio), opcionalmente con su primera sede en la misma operación. */
export class CreateCustomerDto {
  @ApiProperty({ enum: CustomerType, enumName: 'CustomerType' })
  @IsEnum(CustomerType)
  type: CustomerType;

  @RequiredText(160, { example: 'Panadería La Espiga', description: 'Nombre de la persona o del negocio' })
  displayName: string;

  @OptionalText(120, { example: 'María Gómez', description: 'Persona de contacto (útil en negocios)' })
  contactName?: string | null;

  @OptionalPhone()
  contactPhone?: string | null;

  @OptionalEmail()
  contactEmail?: string | null;

  @OptionalText(2000)
  notes?: string | null;

  @ApiPropertyOptional({ type: CreateSiteDto, description: 'Primera sede (se crea en la misma transacción)' })
  @IsOptional()
  @ValidateNested()
  @Type(() => CreateSiteDto)
  site?: CreateSiteDto;
}

/** Edición parcial de un cliente (las sedes se editan aparte). */
export class UpdateCustomerDto extends OmitType(CreateCustomerDto, ['type', 'displayName', 'site'] as const) {
  @PatchRequiredEnum(CustomerType, 'CustomerType')
  type?: CustomerType;

  @PatchRequiredText(160, { example: 'Panadería La Espiga' })
  displayName?: string;
}

export class CustomerSummaryResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: CustomerType, enumName: 'CustomerType' }) type: CustomerType;
  @ApiProperty() displayName: string;
  @ApiProperty({ nullable: true, type: String }) contactName: string | null;
  @ApiProperty({ nullable: true, type: String }) contactPhone: string | null;
  @ApiProperty({ nullable: true, type: String }) contactEmail: string | null;
  @ApiProperty({ description: 'Cantidad de sedes' }) siteCount: number;
  @ApiProperty({ type: [String], description: 'Localidades de sus sedes, sin repetir y en orden de alta' })
  localities: string[];
}

export class CustomerPageResponse extends PageMeta {
  @ApiProperty({ type: [CustomerSummaryResponse] }) items: CustomerSummaryResponse[];
}

/** Ficha del cliente con sus sedes. */
export class CustomerResponse extends OmitType(CustomerSummaryResponse, ['siteCount', 'localities'] as const) {
  @ApiProperty({ nullable: true, type: String }) notes: string | null;
  @ApiProperty({ type: [SiteResponse], description: 'Sedes, en orden de alta' }) sites: SiteResponse[];
  @ApiProperty({ format: 'date-time' }) createdAt: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt: Date;
}
