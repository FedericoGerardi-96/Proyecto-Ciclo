import { ApiProperty } from '@nestjs/swagger';
import { OmitType } from '@nestjs/swagger';
import { OptionalText, PatchRequiredText, RequiredText } from '../../../common/dto-fields.js';

/** Alta de una sede (domicilio) de un cliente. Calle y localidad son lo mínimo para llegar. */
export class CreateSiteDto {
  @OptionalText(80, { example: 'Casa', description: 'Para distinguir sedes ("Casa", "Sucursal Centro")' })
  name?: string | null;

  @RequiredText(160, { example: 'Av. Cabildo 2150', description: 'Calle y número' })
  streetAddress: string;

  @OptionalText(80, { example: '4° B', description: 'Piso, departamento, local' })
  addressDetails?: string | null;

  @RequiredText(80, { example: 'CABA' })
  locality: string;

  @OptionalText(80, { example: 'Buenos Aires' })
  province?: string | null;

  @OptionalText(12, { example: 'C1428' })
  postalCode?: string | null;

  @OptionalText(1000, { description: 'Indicaciones para llegar o entrar (horarios, timbre, portería)' })
  accessNotes?: string | null;
}

/** Edición parcial de una sede. */
export class UpdateSiteDto extends OmitType(CreateSiteDto, ['streetAddress', 'locality'] as const) {
  @PatchRequiredText(160, { example: 'Av. Cabildo 2150' })
  streetAddress?: string;

  @PatchRequiredText(80, { example: 'CABA' })
  locality?: string;
}

export class SiteResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ nullable: true, type: String }) name: string | null;
  @ApiProperty() streetAddress: string;
  @ApiProperty({ nullable: true, type: String }) addressDetails: string | null;
  @ApiProperty() locality: string;
  @ApiProperty({ nullable: true, type: String }) province: string | null;
  @ApiProperty({ nullable: true, type: String }) postalCode: string | null;
  @ApiProperty({ nullable: true, type: String }) accessNotes: string | null;
  @ApiProperty({ description: 'Cantidad de equipos registrados en la sede' }) equipmentCount: number;
}

export class SiteCustomerResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: ['PERSON', 'BUSINESS'], enumName: 'CustomerType' }) type: 'PERSON' | 'BUSINESS';
  @ApiProperty() displayName: string;
}

/** Sede con su cliente. Los equipos se listan con `GET /equipment?siteId=` (paginado). */
export class SiteDetailResponse extends SiteResponse {
  @ApiProperty({ type: SiteCustomerResponse }) customer: SiteCustomerResponse;
}
