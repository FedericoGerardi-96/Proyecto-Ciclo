import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDefined,
  IsInt,
  IsISO8601,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  MAX_INTERVAL_MONTHS,
  MIN_INTERVAL_MONTHS,
} from '../domain/maintenance-plan.js';

/**
 * Sin dependencias de otros DTO: lo usan también las órdenes al finalizar
 * (`TransitionWorkOrderDto.nextMaintenance`).
 */

export const LocalDate = () =>
  applyDecorators(
    Matches(/^20\d{2}-\d{2}-\d{2}$/, {
      message: '$property debe tener el formato AAAA-MM-DD',
    }),
    IsISO8601(
      { strict: true },
      { message: '$property no es una fecha válida' },
    ),
  );

export const IntervalMonths = () =>
  applyDecorators(
    ApiPropertyOptional({
      nullable: true,
      type: Number,
      minimum: MIN_INTERVAL_MONTHS,
      maximum: MAX_INTERVAL_MONTHS,
      example: 6,
      description:
        'Cada cuántos meses conviene (referencia para la próxima vez)',
    }),
    IsOptional(),
    IsInt(),
    Min(MIN_INTERVAL_MONTHS),
    Max(MAX_INTERVAL_MONTHS),
  );

/**
 * Próximo mantenimiento sugerido: una fecha, o meses desde hoy. Con los dos,
 * manda la fecha y los meses quedan como referencia.
 */
export class NextMaintenanceDto {
  @ApiPropertyOptional({ example: '2027-06-17' })
  @ValidateIf(
    (dto: NextMaintenanceDto) =>
      dto.intervalMonths == null || dto.dueOn != null,
  )
  @IsDefined({ message: 'Indicá la fecha o en cuántos meses' })
  @LocalDate()
  dueOn?: string | null;

  @IntervalMonths()
  intervalMonths?: number | null;
}
