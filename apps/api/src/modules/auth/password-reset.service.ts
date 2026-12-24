import {
  GoneException,
  Injectable,
  Logger,
  type OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { AppConfig } from '../../config/app-config.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { Mailer } from '../mail/mailer.js';
import type { ResetPasswordDto } from './dto/auth.dto.js';
import { PasswordService } from './password.service.js';
import { SessionsService } from './sessions.service.js';

/** Política de recuperación (ADR-007). Cambiarla es una decisión de seguridad: documentarla. */
export const PASSWORD_RESET_POLICY = {
  ttlMs: 60 * 60_000,
  /** Enlaces vigentes por cuenta: limita los emails que alguien puede provocar. */
  maxActivePerUser: 3,
} as const;

/** 32 bytes en base64url, sin relleno. */
const RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function hashResetToken(token: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(createHash('sha256').update(token, 'utf8').digest());
}

@Injectable()
export class PasswordResetService implements OnModuleDestroy {
  private readonly logger = new Logger(PasswordResetService.name);
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
    private readonly mailer: Mailer,
    private readonly config: AppConfig,
  ) {}

  /**
   * Pide el enlace. Responde lo mismo, y sin esperar el envío, exista o no la
   * cuenta: ni la respuesta ni su demora revelan qué emails están registrados.
   */
  request(email: string): void {
    if (!this.mailer.available) {
      // El filtro de errores no expone detalles de los 5xx: la web se guía por el 503.
      throw new ServiceUnavailableException(
        'No hay un proveedor de email configurado',
      );
    }
    this.inBackground(this.sendLink(email));
  }

  /**
   * Cambia la contraseña con el enlace. En la misma transacción se borran
   * todos los enlaces y sesiones de la cuenta: quien haya entrado con la
   * contraseña anterior queda afuera.
   */
  async reset(
    dto: ResetPasswordDto,
    currentToken: string | undefined,
  ): Promise<void> {
    if (!RESET_TOKEN_PATTERN.test(dto.token)) throw linkInvalid();
    const reset = await this.prisma.passwordReset.findFirst({
      where: {
        tokenHash: hashResetToken(dto.token),
        expiresAt: { gt: new Date() },
      },
      select: { id: true, userId: true },
    });
    if (!reset) throw linkInvalid();

    // El hashing es costoso: después de verificar el enlace y antes de la transacción.
    const passwordHash = await this.passwords.hash(dto.password);
    const { email } = await this.prisma.$transaction(async (tx) => {
      // Condicional: dos usos simultáneos del enlace no cambian la contraseña dos veces.
      const { count } = await tx.passwordReset.deleteMany({
        where: { id: reset.id, expiresAt: { gt: new Date() } },
      });
      if (count === 0) throw linkInvalid();
      await tx.passwordReset.deleteMany({ where: { userId: reset.userId } });
      await tx.session.deleteMany({ where: { userId: reset.userId } });
      return tx.user.update({
        where: { id: reset.userId },
        data: { passwordHash },
        select: { email: true },
      });
    });

    // El navegador puede tener abierta otra cuenta: también se cierra.
    await this.sessions.revoke(currentToken);
    if (this.mailer.available) {
      this.inBackground(
        this.mailer.send({
          to: email,
          subject: 'Cambiaste tu contraseña de Ciclo',
          text:
            'La contraseña de tu cuenta de Ciclo se cambió recién y cerramos todas las sesiones abiertas.\n\n' +
            `Si no fuiste vos, pedí un enlace nuevo en ${this.config.webUrl}/recuperar para elegir otra.`,
        }),
      );
    }
  }

  /** Espera los envíos en curso (al apagar la API, y en los tests). */
  async settle(): Promise<void> {
    await Promise.all(this.pending);
  }

  onModuleDestroy(): Promise<void> {
    return this.settle();
  }

  private async sendLink(email: string): Promise<void> {
    const token = randomBytes(32).toString('base64url');
    const created = await this.prisma.$transaction(async (tx) => {
      // Bloquea la cuenta: pedidos simultáneos no superan el máximo.
      const [user] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "users" WHERE "email" = ${email} FOR UPDATE`;
      if (!user) return false;

      const now = new Date();
      await tx.passwordReset.deleteMany({
        where: { userId: user.id, expiresAt: { lte: now } },
      });
      // Los enlaces anteriores siguen sirviendo: si pedir otro los anulara,
      // cualquiera podría impedir que la persona recupere su cuenta.
      const active = await tx.passwordReset.count({
        where: { userId: user.id },
      });
      if (active >= PASSWORD_RESET_POLICY.maxActivePerUser) return false;

      await tx.passwordReset.create({
        data: {
          userId: user.id,
          tokenHash: hashResetToken(token),
          createdAt: now,
          expiresAt: new Date(now.getTime() + PASSWORD_RESET_POLICY.ttlMs),
        },
      });
      return true;
    });
    if (!created) return;

    await this.mailer.send({
      to: email,
      subject: 'Elegí una contraseña nueva para Ciclo',
      // El token va en el fragmento: no llega a ningún servidor web ni a sus logs.
      text:
        'Pediste recuperar tu contraseña de Ciclo. Para elegir una nueva, abrí este enlace:\n\n' +
        `${this.config.webUrl}/contrasena#${token}\n\n` +
        'Sirve una sola vez y vence en una hora. Si no lo pediste vos, no hace falta que hagas nada: tu contraseña sigue igual.',
    });
  }

  private inBackground(work: Promise<void>): void {
    const task: Promise<void> = work
      .catch((error: unknown) => {
        // Sin el email ni el enlace: los logs no llevan datos personales ni secretos.
        this.logger.error(
          `Falló un email de recuperación de contraseña (${error instanceof Error ? error.name : 'error'})`,
        );
      })
      .finally(() => this.pending.delete(task));
    this.pending.add(task);
  }
}

/** Mismo error para un enlace inventado, vencido o usado. */
function linkInvalid(): GoneException {
  return new GoneException({
    code: 'RESET_LINK_INVALID',
    message: 'El enlace venció, ya se usó o está incompleto. Pedí uno nuevo.',
  });
}
