export interface MailMessage {
  to: string;
  subject: string;
  /** Texto plano. */
  text: string;
}

/**
 * Salida de emails (ADR-007). Es el único punto que conocen los módulos: para
 * sumar un proveedor alcanza con otra implementación en `MailModule`.
 */
export abstract class Mailer {
  /** Si puede entregar emails. En `false`, `send` no se debe llamar. */
  abstract get available(): boolean;

  abstract send(message: MailMessage): Promise<void>;
}
