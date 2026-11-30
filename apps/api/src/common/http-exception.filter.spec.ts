import {
  ArgumentsHost,
  ConflictException,
  ForbiddenException,
  HttpStatus,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { HttpExceptionFilter, ValidationFailedException } from './http-exception.filter.js';

function createHost() {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ method: 'GET', path: '/x', requestId: 'req-12345678' }),
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter();
  let logError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('devuelve código, mensaje y requestId para un 404', () => {
    const { host, status, json } = createHost();
    filter.catch(new NotFoundException('Cliente no encontrado'), host);

    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({
      error: { code: 'NOT_FOUND', message: 'Cliente no encontrado', requestId: 'req-12345678' },
    });
  });

  it('usa el código FORBIDDEN para 403', () => {
    const { host, json } = createHost();
    filter.catch(new ForbiddenException(), host);
    expect(json.mock.calls[0]?.[0].error.code).toBe('FORBIDDEN');
  });

  it('incluye el detalle por campo en errores de validación', () => {
    const { host, status, json } = createHost();
    filter.catch(new ValidationFailedException({ email: ['email must be an email'] }), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(json.mock.calls[0]?.[0].error).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: { fields: { email: ['email must be an email'] } },
    });
  });

  it('respeta el código y los detalles propios de una excepción 4xx', () => {
    const { host, status, json } = createHost();
    filter.catch(
      new ConflictException({
        code: 'SLUG_TAKEN',
        message: 'No disponible',
        details: { fields: { slug: ['No está disponible'] } },
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(409);
    expect(json.mock.calls[0]?.[0].error).toEqual({
      code: 'SLUG_TAKEN',
      message: 'No disponible',
      requestId: 'req-12345678',
      details: { fields: { slug: ['No está disponible'] } },
    });
  });

  it('ignora códigos propios con formato inválido', () => {
    const { host, json } = createHost();
    filter.catch(new ConflictException({ code: 'not valid!', message: 'x' }), host);
    expect(json.mock.calls[0]?.[0].error.code).toBe('CONFLICT');
  });

  it('oculta el detalle de errores inesperados y los registra en el log', () => {
    const { host, status, json } = createHost();
    filter.catch(new Error('password authentication failed for user "ciclo"'), host);

    expect(status).toHaveBeenCalledWith(500);
    const body = json.mock.calls[0]?.[0];
    expect(body.error).toMatchObject({ code: 'INTERNAL_ERROR', message: 'Ocurrió un error inesperado' });
    expect(JSON.stringify(body)).not.toContain('password');
    expect(logError).toHaveBeenCalled();
  });

  it('oculta también el mensaje de un InternalServerErrorException explícito', () => {
    const { host, json } = createHost();
    filter.catch(new InternalServerErrorException('detalle interno'), host);
    expect(json.mock.calls[0]?.[0].error.message).toBe('Ocurrió un error inesperado');
  });
});
