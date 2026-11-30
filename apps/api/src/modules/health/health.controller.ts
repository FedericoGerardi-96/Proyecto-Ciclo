import {
  Controller,
  Get,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../prisma/prisma.service.js';
import { Public } from '../auth/auth.decorators.js';

export interface HealthStatus {
  status: 'ok';
}

/**
 * - `live`: el proceso responde (no toca dependencias). Para el orquestador.
 * - `ready`: puede atender tráfico real (base de datos accesible).
 */
@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly prisma: PrismaService) {}

  @Get('live')
  @ApiOperation({ summary: 'El proceso está vivo' })
  live(): HealthStatus {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOperation({ summary: 'La API puede atender tráfico (DB accesible)' })
  async ready(): Promise<HealthStatus> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok' };
    } catch (error) {
      this.logger.error('Base de datos no disponible', error instanceof Error ? error.stack : undefined);
      // Mensaje genérico: no exponer detalles de la conexión.
      throw new ServiceUnavailableException('Servicio no disponible');
    }
  }
}
