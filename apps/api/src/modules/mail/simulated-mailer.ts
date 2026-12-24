import { Logger } from '@nestjs/common';
import { appendFile } from 'node:fs/promises';
import { Mailer, type MailMessage } from './mailer.js';

/**
 * SIMULACIÓN para desarrollo y tests: no manda nada, muestra el email en la
 * consola. Nunca se usa en producción: los emails llevan enlaces secretos.
 */
export class SimulatedMailer extends Mailer {
  get available(): boolean {
    return true;
  }

  private readonly logger = new Logger('Email (SIMULACIÓN)');

  constructor(private readonly outboxFile?: string) {
    super();
  }

  async send(message: MailMessage): Promise<void> {
    this.logger.log(
      `No se mandó ningún email. Este sería el mensaje:\nPara: ${message.to}\nAsunto: ${message.subject}\n\n${message.text}`,
    );
    if (this.outboxFile) {
      await appendFile(this.outboxFile, `${JSON.stringify(message)}\n`, {
        mode: 0o600,
      });
    }
  }
}

/** Producción sin proveedor de email: falla de forma explícita, sin loguear el mensaje. */
export class UnavailableMailer extends Mailer {
  get available(): boolean {
    return false;
  }

  send(): Promise<void> {
    return Promise.reject(
      new Error('No hay un proveedor de email configurado'),
    );
  }
}
