import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { isUniqueViolation } from '../../prisma/prisma-errors.js';
import { applyScope, ScopedDb } from '../../prisma/scoped-db.js';
import { contrastTextColor, DEFAULT_PRIMARY_COLOR } from '../tenants/brand-color.js';
import type { LoginDto, RegisterDto } from './dto/auth.dto.js';
import type { MeResponse } from './dto/me.response.js';
import { PasswordService } from './password.service.js';
import { type CreatedSession, type SessionMetadata, SessionsService } from './sessions.service.js';

/** Slugs que chocan con rutas o subdominios propios de la plataforma. */
const RESERVED_SLUGS = new Set([
  'admin', 'api', 'app', 'auth', 'ciclo', 'contrasena', 'docs', 'help', 'invitacion', 'login', 'logout',
  'me', 'recuperar', 'register', 'registro', 'settings', 'soporte', 'static', 'status', 'support', 'www',
]);

export interface AuthResult {
  session: CreatedSession;
  me: MeResponse;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly db: ScopedDb,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
  ) {}

  /**
   * Alta de empresa: usuario propietario + tenant + configuración + membresía +
   * sesión, todo en una transacción (si algo falla no queda nada a medias).
   *
   * Decisión: un email ya registrado devuelve 409. Revela que la cuenta existe
   * (enumeración), compromiso aceptado a cambio de una UX clara; se mitiga con
   * rate limiting. Sumar un usuario existente a otra empresa será por invitación.
   */
  async register(dto: RegisterDto, metadata: SessionMetadata): Promise<AuthResult> {
    if (RESERVED_SLUGS.has(dto.slug)) {
      throw slugTaken();
    }

    // El hashing es costoso: se hace antes de abrir la transacción.
    const passwordHash = await this.passwords.hash(dto.password);

    try {
      const { userId, session } = await this.db.transaction({}, async (tx) => {
        const emailInUse = await tx.user.findUnique({ where: { email: dto.email }, select: { id: true } });
        if (emailInUse) throw emailTaken();
        // El slug no se consulta antes: RLS oculta las empresas ajenas. Lo
        // decide la restricción UNIQUE (ver el catch).

        const user = await tx.user.create({
          data: { email: dto.email, displayName: dto.ownerName, passwordHash },
          select: { id: true },
        });

        // RLS exige que la empresa nueva sea el contexto antes de insertarla:
        // el id (UUIDv7, ADR-005) se genera en la base y se fija primero.
        const [generated] = await tx.$queryRaw<{ id: string }[]>`SELECT uuidv7()::text AS id`;
        const tenantId = generated!.id;
        await applyScope(tx, { tenantId, userId: user.id });

        await tx.tenant.create({
          data: { id: tenantId, name: dto.companyName, slug: dto.slug, settings: { create: {} } },
          select: { id: true },
        });
        await tx.tenantMembership.create({
          data: { tenantId, userId: user.id, role: 'OWNER', status: 'ACTIVE' },
        });
        const session = await this.sessions.create(user.id, metadata, tx);
        return { userId: user.id, session };
      });

      return { session, me: await this.me(userId) };
    } catch (error) {
      // Carrera entre dos registros simultáneos: la restricción UNIQUE de la base decide.
      if (isUniqueViolation(error, 'slug')) throw slugTaken();
      if (isUniqueViolation(error, 'email')) throw emailTaken();
      throw error;
    }
  }

  /**
   * Login. Siempre crea una sesión nueva y revoca la que traiga el navegador
   * (evita fijación de sesión). Credenciales inválidas → mismo error y tiempo
   * similar exista o no el usuario.
   */
  async login(dto: LoginDto, metadata: SessionMetadata, currentToken?: string): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, passwordHash: true },
    });

    const valid = await this.passwords.verify(user?.passwordHash, dto.password);
    if (!user || !valid) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Email o contraseña incorrectos',
      });
    }

    await this.sessions.revoke(currentToken);
    await this.sessions.deleteExpiredForUser(user.id);
    const session = await this.sessions.create(user.id, metadata);
    return { session, me: await this.me(user.id) };
  }

  logout(token: string | undefined): Promise<void> {
    return this.sessions.revoke(token);
  }

  /** Datos del usuario y sus membresías activas. Nunca incluye datos de otras empresas. */
  async me(userId: string): Promise<MeResponse> {
    // Contexto de usuario: RLS solo deja ver sus membresías y sus empresas.
    const user = await this.db.forUser(userId, (tx) =>
      tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          displayName: true,
          memberships: {
            where: { status: 'ACTIVE' },
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              role: true,
              tenant: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  status: true,
                  settings: { select: { primaryColor: true } },
                },
              },
            },
          },
        },
      }),
    );

    const { memberships, ...profile } = user;
    return {
      user: profile,
      memberships: memberships.map(({ tenant: { settings, ...tenant }, ...membership }) => {
        const primaryColor = settings?.primaryColor ?? DEFAULT_PRIMARY_COLOR;
        return {
          ...membership,
          tenant: { ...tenant, primaryColor, primaryContrastColor: contrastTextColor(primaryColor) },
        };
      }),
    };
  }
}

function emailTaken(): ConflictException {
  return new ConflictException({
    code: 'EMAIL_TAKEN',
    message: 'Ya existe una cuenta con ese email. Iniciá sesión.',
    details: { fields: { email: ['Ya está registrado'] } },
  });
}

function slugTaken(): ConflictException {
  return new ConflictException({
    code: 'SLUG_TAKEN',
    message: 'Ese identificador de empresa no está disponible',
    details: { fields: { slug: ['No está disponible'] } },
  });
}
