import { Module } from '@nestjs/common';
import { AuthController, MeController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { MailModule } from '../mail/mail.module.js';
import { PasswordResetController } from './password-reset.controller.js';
import { PasswordResetService } from './password-reset.service.js';
import { PasswordService } from './password.service.js';
import { SessionAuthGuard } from './session-auth.guard.js';
import { SessionsService } from './sessions.service.js';

@Module({
  imports: [MailModule],
  controllers: [AuthController, MeController, PasswordResetController],
  providers: [AuthService, PasswordResetService, PasswordService, SessionsService, SessionAuthGuard],
  exports: [SessionAuthGuard, AuthService, PasswordService, SessionsService],
})
export class AuthModule {}
