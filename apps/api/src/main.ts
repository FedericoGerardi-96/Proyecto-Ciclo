import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp, DOCS_PATH } from './app.setup.js';
import { AppConfig } from './config/app-config.service.js';

async function bootstrap(): Promise<void> {
  // El formato del log se decide antes de validar la configuración completa.
  const json = process.env.LOG_FORMAT === 'json';
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new ConsoleLogger({ json, colors: !json }),
  });

  configureApp(app);

  const config = app.get(AppConfig);
  await app.listen(config.port);

  const logger = new Logger('Bootstrap');
  logger.log(`API escuchando en el puerto ${config.port} (${config.nodeEnv})`);
  if (!config.isProduction) {
    logger.log(`OpenAPI: http://localhost:${config.port}/${DOCS_PATH}`);
  }
}

await bootstrap();
