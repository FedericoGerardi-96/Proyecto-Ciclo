import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from './env.js';

/**
 * Acceso tipado a la configuración. Es el único punto de la app que conoce
 * las variables de entorno; el resto inyecta este servicio.
 */
@Injectable()
export class AppConfig {
  constructor(private readonly config: ConfigService<Env, true>) {}

  get nodeEnv(): Env['NODE_ENV'] {
    return this.config.get('NODE_ENV', { infer: true });
  }

  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }

  get port(): number {
    return this.config.get('PORT', { infer: true });
  }

  get databaseUrl(): string {
    return this.config.get('DATABASE_URL', { infer: true });
  }

  get corsOrigins(): string[] {
    return this.config.get('CORS_ORIGINS', { infer: true });
  }

  get logFormat(): Env['LOG_FORMAT'] {
    return this.config.get('LOG_FORMAT', { infer: true });
  }

  get trustProxyHops(): number {
    return this.config.get('TRUST_PROXY_HOPS', { infer: true });
  }

  /** Dirección pública de la web, sin barra final. En producción es obligatoria. */
  get webUrl(): string {
    return this.config.get('WEB_URL', { infer: true }) ?? 'http://localhost:4200';
  }

  get mailOutboxFile(): string | undefined {
    return this.config.get('MAIL_OUTBOX_FILE', { infer: true });
  }

  get authRateLimitPerMinute(): number {
    return this.config.get('AUTH_RATE_LIMIT_PER_MINUTE', { infer: true });
  }
}
