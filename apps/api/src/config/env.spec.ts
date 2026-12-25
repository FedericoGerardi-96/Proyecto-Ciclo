import { validateEnv } from './env.js';

const base = {
  DATABASE_URL: 'postgresql://user:secret@localhost:5432/ciclo',
};

describe('validateEnv', () => {
  it('aplica valores por defecto seguros', () => {
    const env = validateEnv(base);
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      CORS_ORIGINS: [],
      LOG_FORMAT: 'pretty',
      TRUST_PROXY_HOPS: 0,
      AUTH_RATE_LIMIT_PER_MINUTE: 10,
    });
  });

  it('convierte PORT y separa CORS_ORIGINS por coma', () => {
    const env = validateEnv({
      ...base,
      PORT: '8080',
      CORS_ORIGINS: 'http://localhost:4200, https://app.ciclo.example',
    });
    expect(env.PORT).toBe(8080);
    expect(env.CORS_ORIGINS).toEqual([
      'http://localhost:4200',
      'https://app.ciclo.example',
    ]);
  });

  it('falla si falta DATABASE_URL', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  });

  it('rechaza una URL de base que no es PostgreSQL', () => {
    expect(() =>
      validateEnv({ DATABASE_URL: 'mysql://localhost/ciclo' }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rechaza orígenes CORS que no son http(s)', () => {
    expect(() =>
      validateEnv({ ...base, CORS_ORIGINS: 'javascript:alert(1)' }),
    ).toThrow(/CORS_ORIGINS/);
  });

  it('en producción exige WEB_URL y rechaza guardar los emails en un archivo', () => {
    const production = { ...base, NODE_ENV: 'production' };
    expect(() => validateEnv(production)).toThrow(/WEB_URL/);
    expect(() =>
      validateEnv({
        ...production,
        WEB_URL: 'https://app.ciclo.example',
        MAIL_OUTBOX_FILE: '/tmp/emails',
      }),
    ).toThrow(/MAIL_OUTBOX_FILE/);
    expect(
      validateEnv({ ...production, WEB_URL: 'https://app.ciclo.example/' })
        .WEB_URL,
    ).toBe('https://app.ciclo.example');
  });

  it('no incluye valores de variables en el mensaje de error', () => {
    try {
      validateEnv({ DATABASE_URL: 'mysql://user:super-secreto@host/db' });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain('super-secreto');
    }
  });
});
