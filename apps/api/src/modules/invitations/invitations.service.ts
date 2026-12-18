import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ValidationFailedException } from '../../common/http-exception.filter.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { isUniqueViolation } from '../../prisma/prisma-errors.js';
import { applyScope, ScopedDb, type Tx } from '../../prisma/scoped-db.js';
import { PASSWORD_MAX, PASSWORD_MIN } from '../auth/dto/auth.dto.js';
import { AuthService } from '../auth/auth.service.js';
import { PasswordService } from '../auth/password.service.js';
import {
  type CreatedSession,
  type SessionMetadata,
  SessionsService,
} from '../auth/sessions.service.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import {
  contrastTextColor,
  DEFAULT_PRIMARY_COLOR,
} from '../tenants/brand-color.js';
import type {
  AcceptInvitationDto,
  AcceptInvitationResponse,
  CreateInvitationDto,
  InvitableRole,
  InvitationLinkResponse,
  InvitationPreviewResponse,
  InvitationResponse,
} from './dto/invitations.dto.js';
import {
  hashInvitationToken,
  INVITATION_TOKEN_PATTERN,
  invitationExpiry,
  newInvitationToken,
} from './invitation-token.js';

const INVITATION_SELECT = {
  id: true,
  email: true,
  role: true,
  expiresAt: true,
  createdAt: true,
  invitedBy: { select: { user: { select: { displayName: true } } } },
} as const;

type InvitationRow = {
  id: string;
  email: string;
  role: string;
  expiresAt: Date;
  createdAt: Date;
  invitedBy: { user: { displayName: string } };
};

/** Pendiente = ni aceptada ni anulada (puede estar vencida). */
const PENDING = { acceptedAt: null, revokedAt: null } as const;

/** Invitación encontrada por su enlace, ya validada como aceptable. */
interface OpenInvitation {
  id: string;
  tenantId: string;
  email: string;
  role: InvitableRole;
  expiresAt: Date;
  tokenHashHex: string;
  tenant: { name: string; slug: string; primaryColor: string };
  invitedBy: string;
}

export interface AcceptResult {
  /** Sesión nueva (no hay si se aceptó con la sesión que ya era de esa cuenta). */
  session?: CreatedSession;
  response: AcceptInvitationResponse;
}

/**
 * Invitaciones al personal por enlace (ADR-006).
 *
 * - Administración (`ctx`): solo con el `TenantContext` verificado y
 *   `ScopedDb.forTenant`; el propietario nunca elige la empresa.
 * - Enlace público: la invitación se busca por el hash del token con el
 *   contexto RLS `invitationTokenHash`, que solo deja ver esa fila. Recién
 *   después se fija su empresa como contexto, como hace el registro.
 */
@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly db: ScopedDb,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
    private readonly auth: AuthService,
  ) {}

  // --- Administración --------------------------------------------------------

  async list(ctx: TenantContext): Promise<InvitationResponse[]> {
    const rows = await this.db.forTenant(ctx, (tx) =>
      tx.tenantInvitation.findMany({
        where: { tenantId: ctx.tenantId, ...PENDING },
        orderBy: { createdAt: 'desc' },
        select: INVITATION_SELECT,
      }),
    );
    const now = Date.now();
    return rows.map((row) => toResponse(row, now));
  }

  async create(
    ctx: TenantContext,
    dto: CreateInvitationDto,
  ): Promise<InvitationLinkResponse> {
    const { token, hash } = newInvitationToken();
    try {
      const row = await this.db.forTenant(ctx, async (tx) => {
        const member = await tx.tenantMembership.findFirst({
          where: { tenantId: ctx.tenantId, user: { email: dto.email } },
          select: { id: true },
        });
        if (member) throw alreadyMember();

        const pending = await tx.tenantInvitation.findFirst({
          where: { tenantId: ctx.tenantId, email: dto.email, ...PENDING },
          select: { id: true },
        });
        if (pending) throw invitationPending(pending.id);

        return tx.tenantInvitation.create({
          data: {
            tenantId: ctx.tenantId,
            email: dto.email,
            role: dto.role,
            tokenHash: hash,
            expiresAt: invitationExpiry(),
            invitedByMembershipId: ctx.membershipId,
          },
          select: INVITATION_SELECT,
        });
      });
      return { invitation: toResponse(row), token };
    } catch (error) {
      // Dos altas simultáneas para el mismo email: decide el índice único parcial.
      if (isUniqueViolation(error, 'email')) throw invitationPending();
      throw error;
    }
  }

  /** Enlace nuevo: el anterior deja de servir y el vencimiento se renueva. */
  async regenerate(
    ctx: TenantContext,
    id: string,
  ): Promise<InvitationLinkResponse> {
    const { token, hash } = newInvitationToken();
    const row = await this.db.forTenant(ctx, async (tx) => {
      const { count } = await tx.tenantInvitation.updateMany({
        where: { id, tenantId: ctx.tenantId, ...PENDING },
        data: { tokenHash: hash, expiresAt: invitationExpiry() },
      });
      if (count === 0) throw invitationNotFound();
      return tx.tenantInvitation.findUniqueOrThrow({
        where: { id },
        select: INVITATION_SELECT,
      });
    });
    return { invitation: toResponse(row), token };
  }

  async revoke(ctx: TenantContext, id: string): Promise<void> {
    await this.db.forTenant(ctx, async (tx) => {
      const { count } = await tx.tenantInvitation.updateMany({
        where: { id, tenantId: ctx.tenantId, ...PENDING },
        data: {
          revokedAt: new Date(),
          revokedByMembershipId: ctx.membershipId,
        },
      });
      if (count === 0) throw invitationNotFound();
    });
  }

  // --- Enlace público --------------------------------------------------------

  async preview(
    token: string,
    sessionToken: string | undefined,
  ): Promise<InvitationPreviewResponse> {
    const invitation = await this.findOpen(token);
    const [account, session] = await Promise.all([
      this.prisma.user.findUnique({
        where: { email: invitation.email },
        select: { id: true, passwordHash: true },
      }),
      this.sessions.validate(sessionToken),
    ]);
    return {
      tenant: {
        ...invitation.tenant,
        primaryContrastColor: contrastTextColor(invitation.tenant.primaryColor),
      },
      email: invitation.email,
      role: invitation.role,
      invitedBy: invitation.invitedBy,
      expiresAt: invitation.expiresAt,
      accountExists: account !== null,
      signedInAsInvitee: account !== null && session?.userId === account.id,
    };
  }

  /**
   * Acepta la invitación:
   * - Con la sesión de la cuenta invitada → sin contraseña, misma sesión.
   * - Email con cuenta, sin su sesión → su contraseña (como el login).
   * - Email sin cuenta → nombre y contraseña: se crea la cuenta.
   * En los dos últimos casos se inicia una sesión nueva y se revoca la del navegador.
   */
  async accept(
    dto: AcceptInvitationDto,
    sessionToken: string | undefined,
    metadata: SessionMetadata,
  ): Promise<AcceptResult> {
    const invitation = await this.findOpen(dto.token);
    const [account, session] = await Promise.all([
      this.prisma.user.findUnique({
        where: { email: invitation.email },
        select: { id: true, passwordHash: true },
      }),
      this.sessions.validate(sessionToken),
    ]);

    let newUser: { displayName: string; passwordHash: string } | undefined;
    const keepSession = account !== null && session?.userId === account.id;

    if (account && !keepSession) {
      if (!dto.password)
        throw new ValidationFailedException({
          password: ['Ingresá tu contraseña'],
        });
      const valid = await this.passwords.verify(
        account.passwordHash,
        dto.password,
      );
      if (!valid) {
        throw new UnauthorizedException({
          code: 'INVALID_CREDENTIALS',
          message: 'La contraseña no es correcta',
        });
      }
    } else if (!account) {
      newUser = await this.newAccount(dto);
    }

    try {
      const { userId, created } = await this.db.transaction(
        {
          tenantId: invitation.tenantId,
          invitationTokenHash: invitation.tokenHashHex,
        },
        async (tx) => {
          const userId =
            account?.id ??
            (
              await tx.user.create({
                data: {
                  email: invitation.email,
                  displayName: newUser!.displayName,
                  passwordHash: newUser!.passwordHash,
                },
                select: { id: true },
              })
            ).id;
          await applyScope(tx, {
            tenantId: invitation.tenantId,
            userId,
            invitationTokenHash: invitation.tokenHashHex,
          });

          // Condicional: dos aceptaciones simultáneas no crean dos membresías.
          const { count } = await tx.tenantInvitation.updateMany({
            where: {
              id: invitation.id,
              ...PENDING,
              expiresAt: { gt: new Date() },
            },
            data: { acceptedAt: new Date() },
          });
          if (count === 0) throw await this.unavailable(tx, invitation.id);

          await tx.tenantMembership.create({
            data: {
              tenantId: invitation.tenantId,
              userId,
              role: invitation.role,
              status: 'ACTIVE',
            },
          });
          const created = keepSession
            ? undefined
            : await this.sessions.create(userId, metadata, tx);
          return { userId, created };
        },
      );

      if (created) await this.sessions.revoke(sessionToken);
      const me = await this.auth.me(userId);
      return {
        session: created,
        response: {
          user: me.user,
          memberships: me.memberships,
          slug: invitation.tenant.slug,
        },
      };
    } catch (error) {
      if (isUniqueViolation(error, 'user_id')) throw alreadyMember();
      if (isUniqueViolation(error, 'email')) {
        throw new ConflictException({
          code: 'EMAIL_TAKEN',
          message: 'Ese email ya tiene cuenta. Volvé a abrir el enlace.',
        });
      }
      throw error;
    }
  }

  /** Busca la invitación del enlace y verifica que se pueda aceptar. */
  private async findOpen(token: string): Promise<OpenInvitation> {
    if (!INVITATION_TOKEN_PATTERN.test(token)) throw invitationNotFound();
    const tokenHashHex = Buffer.from(hashInvitationToken(token)).toString(
      'hex',
    );

    return this.db.transaction(
      { invitationTokenHash: tokenHashHex },
      async (tx) => {
        const row = await tx.tenantInvitation.findUnique({
          where: { tokenHash: hashInvitationToken(token) },
          select: {
            id: true,
            tenantId: true,
            email: true,
            role: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
            invitedByMembershipId: true,
          },
        });
        if (!row) throw invitationNotFound();
        if (row.acceptedAt)
          throw invitationGone(
            'INVITATION_ACCEPTED',
            'Esta invitación ya se usó.',
          );
        if (row.revokedAt)
          throw invitationGone(
            'INVITATION_REVOKED',
            'Esta invitación fue anulada.',
          );
        if (row.expiresAt.getTime() <= Date.now())
          throw invitationGone('INVITATION_EXPIRED', 'Esta invitación venció.');

        // Recién ahora se conoce la empresa: se fija como contexto para leerla.
        await applyScope(tx, {
          tenantId: row.tenantId,
          invitationTokenHash: tokenHashHex,
        });
        const tenant = await tx.tenant.findUniqueOrThrow({
          where: { id: row.tenantId },
          select: {
            name: true,
            slug: true,
            status: true,
            settings: { select: { primaryColor: true } },
          },
        });
        if (tenant.status !== 'ACTIVE') {
          throw new ForbiddenException({
            code: 'TENANT_SUSPENDED',
            message: 'La empresa está suspendida',
          });
        }
        const sender = await tx.tenantMembership.findUniqueOrThrow({
          where: {
            tenantId_id: {
              tenantId: row.tenantId,
              id: row.invitedByMembershipId,
            },
          },
          select: { user: { select: { displayName: true } } },
        });

        return {
          id: row.id,
          tenantId: row.tenantId,
          email: row.email,
          role: row.role as InvitableRole,
          expiresAt: row.expiresAt,
          tokenHashHex,
          tenant: {
            name: tenant.name,
            slug: tenant.slug,
            primaryColor:
              tenant.settings?.primaryColor ?? DEFAULT_PRIMARY_COLOR,
          },
          invitedBy: sender.user.displayName,
        };
      },
    );
  }

  private async newAccount(
    dto: AcceptInvitationDto,
  ): Promise<{ displayName: string; passwordHash: string }> {
    const fields: Record<string, string[]> = {};
    if (!dto.displayName)
      fields['displayName'] = ['Ingresá tu nombre y apellido'];
    if (
      !dto.password ||
      dto.password.length < PASSWORD_MIN ||
      dto.password.length > PASSWORD_MAX
    ) {
      fields['password'] = [
        `Usá entre ${PASSWORD_MIN} y ${PASSWORD_MAX} caracteres`,
      ];
    }
    if (Object.keys(fields).length > 0)
      throw new ValidationFailedException(fields);
    // El hashing es costoso: se hace antes de abrir la transacción.
    return {
      displayName: dto.displayName!,
      passwordHash: await this.passwords.hash(dto.password!),
    };
  }

  /** Por qué una invitación dejó de poder aceptarse entre la búsqueda y la aceptación. */
  private async unavailable(tx: Tx, id: string): Promise<GoneException> {
    const row = await tx.tenantInvitation.findUnique({
      where: { id },
      select: { acceptedAt: true, revokedAt: true },
    });
    if (row?.revokedAt)
      return invitationGone(
        'INVITATION_REVOKED',
        'Esta invitación fue anulada.',
      );
    if (row?.acceptedAt)
      return invitationGone(
        'INVITATION_ACCEPTED',
        'Esta invitación ya se usó.',
      );
    return invitationGone('INVITATION_EXPIRED', 'Esta invitación venció.');
  }
}

function toResponse(row: InvitationRow, now = Date.now()): InvitationResponse {
  return {
    id: row.id,
    email: row.email,
    role: row.role as InvitableRole,
    expiresAt: row.expiresAt,
    expired: row.expiresAt.getTime() <= now,
    createdAt: row.createdAt,
    invitedBy: { displayName: row.invitedBy.user.displayName },
  };
}

function invitationNotFound(): NotFoundException {
  return new NotFoundException({
    code: 'INVITATION_NOT_FOUND',
    message: 'No encontramos esa invitación',
  });
}

function invitationGone(code: string, message: string): GoneException {
  return new GoneException({ code, message });
}

function alreadyMember(): ConflictException {
  return new ConflictException({
    code: 'ALREADY_MEMBER',
    message: 'Esa persona ya es miembro de la empresa',
    details: { fields: { email: ['Ya es miembro de la empresa'] } },
  });
}

function invitationPending(invitationId?: string): ConflictException {
  return new ConflictException({
    code: 'INVITATION_PENDING',
    message: 'Ya hay una invitación pendiente para ese email',
    details: {
      fields: { email: ['Ya tiene una invitación pendiente'] },
      ...(invitationId ? { invitationId } : {}),
    },
  });
}
