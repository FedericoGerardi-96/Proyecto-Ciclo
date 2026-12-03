import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { SEARCH_MAX_LENGTH } from './search.js';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/** Parámetros de listado paginado con búsqueda (`?search=&page=&pageSize=`). */
export class PageQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  page: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_SIZE, default: DEFAULT_PAGE_SIZE })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  pageSize: number = DEFAULT_PAGE_SIZE;

  @ApiPropertyOptional({
    maxLength: SEARCH_MAX_LENGTH,
    description: 'Palabras a buscar (sin distinguir mayúsculas ni acentos); cada una debe aparecer en algún campo',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value))
  @IsString()
  @MaxLength(SEARCH_MAX_LENGTH)
  search?: string;
}

/** `skip`/`take` de Prisma para la página pedida. */
export function pageArgs(query: Pick<PageQueryDto, 'page' | 'pageSize'>): { skip: number; take: number } {
  return { skip: (query.page - 1) * query.pageSize, take: query.pageSize };
}

/** Metadatos comunes de las respuestas paginadas (cada listado declara su `items`). */
export class PageMeta {
  @ApiProperty({ example: 1 }) page: number;
  @ApiProperty({ example: DEFAULT_PAGE_SIZE }) pageSize: number;
  @ApiProperty({ example: 42, description: 'Total de resultados (todas las páginas)' }) total: number;
}

export interface Page<T> extends PageMeta {
  items: T[];
}
