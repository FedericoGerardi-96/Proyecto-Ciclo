import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AppConfig } from '../../config/app-config.service.js';
import { AuthRateLimit, CurrentSession, Public } from './auth.decorators.js';
import { type AuthResult, AuthService } from './auth.service.js';
import { LoginDto, RegisterDto } from './dto/auth.dto.js';
import { MeResponse } from './dto/me.response.js';
import { readSessionCookie } from './session-auth.guard.js';
import { SESSION_COOKIE_DOC, sessionCookieName, sessionCookieOptions } from './session-policy.js';
import type { SessionMetadata, ValidSession } from './sessions.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: AppConfig,
  ) {}

  @Post('register')
  @Public()
  @AuthRateLimit()
  @ApiOperation({ summary: 'Crea una empresa con su usuario propietario e inicia sesión' })
  @ApiCreatedResponse({ type: MeResponse, description: 'Setea la cookie de sesión' })
  @ApiConflictResponse({ description: 'EMAIL_TAKEN o SLUG_TAKEN' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
  @ApiTooManyRequestsResponse()
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MeResponse> {
    const result = await this.auth.register(dto, sessionMetadata(req));
    return this.startSession(res, result);
  }

  @Post('login')
  @Public()
  @AuthRateLimit()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Inicia sesión con email y contraseña' })
  @ApiOkResponse({ type: MeResponse, description: 'Setea la cookie de sesión' })
  @ApiUnauthorizedResponse({ description: 'INVALID_CREDENTIALS' })
  @ApiTooManyRequestsResponse()
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MeResponse> {
    const currentToken = readSessionCookie(req, this.config.isProduction);
    const result = await this.auth.login(dto, sessionMetadata(req), currentToken);
    return this.startSession(res, result);
  }

  /** Público e idempotente: cerrar sesión siempre "funciona", haya o no sesión. */
  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cierra la sesión actual' })
  @ApiNoContentResponse()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(readSessionCookie(req, this.config.isProduction));
    res.clearCookie(sessionCookieName(this.config.isProduction), sessionCookieOptions(this.config.isProduction));
  }

  private startSession(res: Response, { session, me }: AuthResult): MeResponse {
    res.cookie(
      sessionCookieName(this.config.isProduction),
      session.token,
      sessionCookieOptions(this.config.isProduction, session.expiresAt),
    );
    return me;
  }
}

@ApiTags('auth')
@ApiCookieAuth(SESSION_COOKIE_DOC)
@Controller('me')
export class MeController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  @ApiOperation({ summary: 'Usuario autenticado y sus empresas' })
  @ApiOkResponse({ type: MeResponse })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  me(@CurrentSession() session: ValidSession): Promise<MeResponse> {
    return this.auth.me(session.userId);
  }
}

function sessionMetadata(req: Request): SessionMetadata {
  return { ipAddress: req.ip, userAgent: req.get('user-agent') };
}
