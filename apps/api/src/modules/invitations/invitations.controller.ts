import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiGoneResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AppConfig } from '../../config/app-config.service.js';
import { AuthRateLimit, Public } from '../auth/auth.decorators.js';
import { readSessionCookie } from '../auth/session-auth.guard.js';
import {
  SESSION_COOKIE_DOC,
  sessionCookieName,
  sessionCookieOptions,
} from '../auth/session-policy.js';
import {
  CurrentTenant,
  Roles,
  type TenantContext,
} from '../tenancy/tenant-context.js';
import {
  AcceptInvitationDto,
  AcceptInvitationResponse,
  CreateInvitationDto,
  InvitationLinkResponse,
  InvitationPreviewResponse,
  InvitationResponse,
  InvitationTokenDto,
} from './dto/invitations.dto.js';
import { InvitationsService } from './invitations.service.js';

@ApiTags('invitations')
@ApiCookieAuth(SESSION_COOKIE_DOC)
@ApiHeader({
  name: 'X-Tenant',
  required: true,
  description: 'Slug de la empresa activa',
})
@ApiBadRequestResponse({ description: 'TENANT_REQUIRED' })
@ApiNotFoundResponse({ description: 'TENANT_NOT_FOUND o INVITATION_NOT_FOUND' })
@ApiForbiddenResponse({ description: 'TENANT_SUSPENDED o FORBIDDEN_ROLE' })
@Controller('tenants/current/invitations')
export class TenantInvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get()
  @Roles('OWNER', 'COORDINATOR')
  @ApiOperation({ summary: 'Invitaciones pendientes (incluye las vencidas)' })
  @ApiOkResponse({ type: [InvitationResponse] })
  list(@CurrentTenant() ctx: TenantContext): Promise<InvitationResponse[]> {
    return this.invitations.list(ctx);
  }

  @Post()
  @Roles('OWNER')
  @ApiOperation({
    summary:
      'Invita a una persona como coordinador o técnico (solo propietario)',
  })
  @ApiCreatedResponse({
    type: InvitationLinkResponse,
    description: 'El token se muestra una sola vez',
  })
  @ApiConflictResponse({ description: 'ALREADY_MEMBER o INVITATION_PENDING' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  create(
    @CurrentTenant() ctx: TenantContext,
    @Body() dto: CreateInvitationDto,
  ): Promise<InvitationLinkResponse> {
    return this.invitations.create(ctx, dto);
  }

  @Post(':id/link')
  @Roles('OWNER')
  @ApiOperation({
    summary:
      'Genera un enlace nuevo: el anterior deja de servir y el vencimiento se renueva',
  })
  @ApiCreatedResponse({ type: InvitationLinkResponse })
  regenerate(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<InvitationLinkResponse> {
    return this.invitations.regenerate(ctx, id);
  }

  @Delete(':id')
  @Roles('OWNER')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Anula una invitación pendiente' })
  @ApiNoContentResponse()
  revoke(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.invitations.revoke(ctx, id);
  }
}

/**
 * Enlace de invitación: rutas públicas (la persona puede no tener cuenta) con
 * el límite estricto de autenticación. El token viaja en el body.
 */
@ApiTags('invitations')
@ApiTooManyRequestsResponse()
@ApiNotFoundResponse({ description: 'INVITATION_NOT_FOUND' })
@ApiGoneResponse({
  description: 'INVITATION_EXPIRED, INVITATION_REVOKED o INVITATION_ACCEPTED',
})
@ApiForbiddenResponse({ description: 'TENANT_SUSPENDED' })
@Controller('invitations')
export class InvitationLinksController {
  constructor(
    private readonly invitations: InvitationsService,
    private readonly config: AppConfig,
  ) {}

  @Post('preview')
  @Public()
  @AuthRateLimit()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Qué empresa invita, con qué rol y cómo se acepta' })
  @ApiOkResponse({ type: InvitationPreviewResponse })
  preview(
    @Body() dto: InvitationTokenDto,
    @Req() req: Request,
  ): Promise<InvitationPreviewResponse> {
    return this.invitations.preview(
      dto.token,
      readSessionCookie(req, this.config.isProduction),
    );
  }

  @Post('accept')
  @Public()
  @AuthRateLimit()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Acepta la invitación e inicia sesión' })
  @ApiOkResponse({
    type: AcceptInvitationResponse,
    description: 'Setea la cookie de sesión si hace falta una nueva',
  })
  @ApiUnauthorizedResponse({ description: 'INVALID_CREDENTIALS' })
  @ApiConflictResponse({ description: 'ALREADY_MEMBER o EMAIL_TAKEN' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  async accept(
    @Body() dto: AcceptInvitationDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AcceptInvitationResponse> {
    const { session, response } = await this.invitations.accept(
      dto,
      readSessionCookie(req, this.config.isProduction),
      { ipAddress: req.ip, userAgent: req.get('user-agent') },
    );
    if (session) {
      res.cookie(
        sessionCookieName(this.config.isProduction),
        session.token,
        sessionCookieOptions(this.config.isProduction, session.expiresAt),
      );
    }
    return response;
  }
}
