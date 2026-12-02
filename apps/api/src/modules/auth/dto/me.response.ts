import { ApiProperty } from '@nestjs/swagger';

export class MeTenantResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'ClimaSur Servicios' }) name: string;
  @ApiProperty({ example: 'climasur' }) slug: string;
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'] }) status: 'ACTIVE' | 'SUSPENDED';
  @ApiProperty({ example: '#0E7490', description: 'Color de marca (#RRGGBB)' }) primaryColor: string;
  @ApiProperty({ enum: ['#FFFFFF', '#000000'], description: 'Texto legible sobre el color de marca' })
  primaryContrastColor: string;
}

export class MeMembershipResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: ['OWNER', 'COORDINATOR', 'TECHNICIAN'] }) role: 'OWNER' | 'COORDINATOR' | 'TECHNICIAN';
  @ApiProperty({ type: MeTenantResponse }) tenant: MeTenantResponse;
}

export class MeUserResponse {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() email: string;
  @ApiProperty() displayName: string;
}

/** Usuario autenticado y las empresas a las que pertenece (solo membresías activas). */
export class MeResponse {
  @ApiProperty({ type: MeUserResponse }) user: MeUserResponse;
  @ApiProperty({ type: [MeMembershipResponse] }) memberships: MeMembershipResponse[];
}
