import { VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { requestIdMiddleware } from './common/request-id.middleware.js';
import { createValidationPipe } from './common/validation.js';
import { AppConfig } from './config/app-config.service.js';
import { LOGO_CONTENT_TYPES, LOGO_MAX_BYTES } from './modules/tenants/logo-image.js';
import { SESSION_COOKIE_DOC, sessionCookieName } from './modules/auth/session-policy.js';

export const API_PREFIX = 'api';
export const DOCS_PATH = `${API_PREFIX}/docs`;

/**
 * Configuración HTTP compartida por `main.ts` y los tests e2e, para que las
 * pruebas ejerciten exactamente el mismo pipeline que producción.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(AppConfig);

  // req.ip sale de X-Forwarded-For solo si hay proxies confiables configurados.
  app.set('trust proxy', config.trustProxyHops);

  app.use(requestIdMiddleware);
  app.use(helmet());
  // Las respuestas contienen datos privados por usuario y empresa: ningún
  // navegador ni proxy intermedio debe guardarlas.
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.disable('x-powered-by');
  app.useBodyParser('json', { limit: '100kb' });
  // Único cuerpo binario: el logo de la empresa (ADR-008).
  app.useBodyParser('raw', { type: [...LOGO_CONTENT_TYPES], limit: LOGO_MAX_BYTES });
  // Cookies sin firmar: el token de sesión ya es aleatorio y se valida contra la base.
  app.use(cookieParser());

  app.enableCors({
    // Lista explícita; sin comodines. Con cookies de sesión (ADR-003) `credentials` es necesario.
    origin: config.corsOrigins,
    credentials: true,
  });

  // Rutas: /api/v1/...
  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableShutdownHooks();

  if (!config.isProduction) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Ciclo API')
        .setDescription('API REST de Ciclo. Errores con formato { error: { code, message, requestId, details? } }.')
        .setVersion('1')
        .addCookieAuth(sessionCookieName(config.isProduction), { type: 'apiKey', in: 'cookie' }, SESSION_COOKIE_DOC)
        .build(),
    );
    SwaggerModule.setup(DOCS_PATH, app, document);
  }
}
