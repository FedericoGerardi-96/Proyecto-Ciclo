import { Module } from '@nestjs/common';
import { AuthController, MeController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PasswordService } from './password.service.js';
import { SessionAuthGuard } from './session-auth.guard.js';
import { SessionsService } from './sessions.service.js';

@Module({
  controllers: [AuthController, MeController],
  providers: [AuthService, PasswordService, SessionsService, SessionAuthGuard],
  exports: [SessionAuthGuard, AuthService, PasswordService, SessionsService],
})
export class AuthModule {}
