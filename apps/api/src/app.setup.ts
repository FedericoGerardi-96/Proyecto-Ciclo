import { VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { requestIdMiddleware } from './common/request-id.middleware.js';
import { createValidationPipe } from './common/validation.js';
import { AppConfig } from './config/app-config.service.js';

export const API_PREFIX = 'api';
export const DOCS_PATH = `${API_PREFIX}/docs`;

/**
 * Configuración HTTP compartida por `main.ts` y los tests e2e, para que las
 * pruebas ejerciten exactamente el mismo pipeline que producción.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(AppConfig);

  app.use(requestIdMiddleware);
  app.use(helmet());
  app.disable('x-powered-by');
  app.useBodyParser('json', { limit: '100kb' });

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
        .build(),
    );
    SwaggerModule.setup(DOCS_PATH, app, document);
  }
}
