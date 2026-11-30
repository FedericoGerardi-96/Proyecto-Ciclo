import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

/** Formato único de error de la API (documentado en OpenAPI). */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    requestId: string | undefined;
    details?: unknown;
  };
}

/** Errores de validación con detalle por campo (ver `validationExceptionFactory`). */
export class ValidationFailedException extends HttpException {
  constructor(readonly fieldErrors: Record<string, string[]>) {
    super('Los datos enviados no son válidos', HttpStatus.UNPROCESSABLE_ENTITY);
  }
}

const CODE_BY_STATUS: Partial<Record<number, string>> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'VALIDATION_ERROR',
  429: 'TOO_MANY_REQUESTS',
  503: 'SERVICE_UNAVAILABLE',
};

/**
 * Convierte cualquier excepción en `ApiErrorBody`.
 * - 4xx: se devuelve el mensaje de la excepción (pensado para el usuario).
 * - 5xx inesperados: mensaje genérico; el detalle va solo al log, con el requestId.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpException');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    // Una excepción 4xx puede traer su propio código y detalles:
    // `new ConflictException({ code: 'SLUG_TAKEN', message, details })`.
    const custom = status < 500 ? this.customPayload(exception) : {};

    const body: ApiErrorBody = {
      error: {
        code: custom.code ?? CODE_BY_STATUS[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'ERROR'),
        message: this.publicMessage(exception, status),
        requestId: req.requestId,
      },
    };

    if (exception instanceof ValidationFailedException) {
      body.error.details = { fields: exception.fieldErrors };
    } else if (custom.details !== undefined) {
      body.error.details = custom.details;
    }

    if (status >= 500) {
      this.logger.error(
        `${req.method} ${req.path} -> ${status} [requestId=${req.requestId}]`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    res.status(status).json(body);
  }

  private customPayload(exception: unknown): { code?: string; details?: unknown } {
    if (!(exception instanceof HttpException)) {
      return {};
    }
    const response = exception.getResponse();
    if (typeof response !== 'object' || response === null) {
      return {};
    }
    const { code, details } = response as { code?: unknown; details?: unknown };
    return {
      ...(typeof code === 'string' && /^[A-Z][A-Z0-9_]*$/.test(code) ? { code } : {}),
      ...(details !== undefined ? { details } : {}),
    };
  }

  private publicMessage(exception: unknown, status: number): string {
    if (!(exception instanceof HttpException)) {
      return 'Ocurrió un error inesperado';
    }
    if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
      return 'Ocurrió un error inesperado';
    }
    const response = exception.getResponse();
    if (typeof response === 'string') {
      return response;
    }
    const message = (response as { message?: unknown }).message;
    if (typeof message === 'string') {
      return message;
    }
    return exception.message;
  }
}
