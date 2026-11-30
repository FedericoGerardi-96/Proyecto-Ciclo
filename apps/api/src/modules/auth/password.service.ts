import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';

/**
 * Hashing de contraseñas con Argon2id (parámetros OWASP: m=19 MiB, t=2, p=1).
 * Ver ADR-003.
 */
@Injectable()
export class PasswordService {
  // El algoritmo por defecto de @node-rs/argon2 es Argon2id (su enum es `const`
  // y no se puede importar con isolatedModules). El test unitario verifica el prefijo.
  private static readonly OPTIONS = {
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  } as const;

  /** Hash de una contraseña aleatoria: se verifica contra él cuando el usuario no existe. */
  private dummyHash: Promise<string> | undefined;

  hash(password: string): Promise<string> {
    return hash(password, PasswordService.OPTIONS);
  }

  /**
   * Verifica una contraseña. Si no hay hash (usuario inexistente o sin
   * contraseña) igual ejecuta una verificación completa contra un hash ficticio,
   * para que el tiempo de respuesta no revele si el email está registrado.
   */
  async verify(passwordHash: string | null | undefined, password: string): Promise<boolean> {
    if (!passwordHash) {
      await verify(await this.getDummyHash(), password).catch(() => false);
      return false;
    }
    try {
      return await verify(passwordHash, password);
    } catch {
      // Hash corrupto o con formato inesperado: nunca autenticar.
      return false;
    }
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.hash(randomBytes(32).toString('base64url'));
    return this.dummyHash;
  }
}
