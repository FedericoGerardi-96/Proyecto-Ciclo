import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import {
  InvitationLinksController,
  TenantInvitationsController,
} from './invitations.controller.js';
import { InvitationsService } from './invitations.service.js';

/** Invitaciones al personal por enlace (ADR-006). */
@Module({
  imports: [AuthModule],
  controllers: [TenantInvitationsController, InvitationLinksController],
  providers: [InvitationsService],
})
export class InvitationsModule {}
