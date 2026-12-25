import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiGoneResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AppConfig } from '../../config/app-config.service.js';
import { AuthRateLimit, Public } from './auth.decorators.js';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/auth.dto.js';
import { PasswordResetService } from './password-reset.service.js';
import { readSessionCookie } from './session-auth.guard.js';
import { sessionCookieName, sessionCookieOptions } from './session-policy.js';

/** Recuperación de contraseña por email (ADR-007). Rutas públicas con el límite estricto. */
@ApiTags('auth')
@ApiTooManyRequestsResponse()
@ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR' })
@Controller('auth/password')
export class PasswordResetController {
  constructor(
    private readonly resets: PasswordResetService,
    private readonly config: AppConfig,
  ) {}

  @Post('forgot')
  @Public()
  @AuthRateLimit()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Manda un enlace para elegir otra contraseña, si el email tiene cuenta',
  })
  @ApiAcceptedResponse({ description: 'Igual exista o no la cuenta' })
  @ApiServiceUnavailableResponse({ description: 'Sin proveedor de email' })
  forgot(@Body() dto: ForgotPasswordDto): void {
    this.resets.request(dto.email);
  }

  @Post('reset')
  @Public()
  @AuthRateLimit()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Cambia la contraseña con el enlace y cierra todas las sesiones de la cuenta',
  })
  @ApiNoContentResponse({ description: 'Hay que iniciar sesión de nuevo' })
  @ApiGoneResponse({ description: 'RESET_LINK_INVALID' })
  async reset(
    @Body() dto: ResetPasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const { isProduction } = this.config;
    await this.resets.reset(dto, readSessionCookie(req, isProduction));
    res.clearCookie(
      sessionCookieName(isProduction),
      sessionCookieOptions(isProduction),
    );
  }
}
