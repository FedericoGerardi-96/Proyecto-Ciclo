import { createHash } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PasswordResetService } from '../../src/modules/auth/password-reset.service.js';
import { Mailer, type MailMessage } from '../../src/modules/mail/mailer.js';
import {
  cookie,
  createTestApp,
  registration,
  resetDatabase,
  sessionTokenFrom,
  setCookieHeader,
  type TestApp,
} from './helpers.js';

const NEW_PASSWORD = 'una clave nueva 456';

describe('Recuperar la contraseña (integración con PostgreSQL)', () => {
  let ctx: TestApp;
  let http: App;
  let sent: MailMessage[];
  let mailer: Mailer;

  beforeAll(async () => {
    ctx = await createTestApp();
    http = ctx.app.getHttpServer() as App;
    mailer = ctx.app.get(Mailer, { strict: false });
  });

  beforeEach(async () => {
    await resetDatabase(ctx.admin);
    sent = [];
    vi.spyOn(mailer, 'send').mockImplementation((message) => {
      sent.push(message);
      return Promise.resolve();
    });
  });

  afterEach(() => vi.restoreAllMocks());
  afterAll(() => ctx.app.close());

  const post = (path: string, body: object) =>
    request(http).post(`/api/v1/auth/${path}`).send(body);
  const settle = () => ctx.app.get(PasswordResetService).settle();

  const register = async () => {
    const data = registration();
    const session = sessionTokenFrom(await post('register', data).expect(201))!;
    return { email: data.email, password: data.password, session };
  };

  /** Pide el enlace y devuelve el token que llegó por email. */
  const requestToken = async (email: string): Promise<string> => {
    await post('password/forgot', { email }).expect(202);
    await settle();
    return tokenIn(sent.at(-1)!);
  };

  it('manda un enlace a la web, permite entrar con la contraseña nueva y no con la anterior', async () => {
    const { email, password } = await register();
    const token = await requestToken(` ${email.toUpperCase()} `);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(email);
    expect(sent[0]!.text).toContain(
      `http://localhost:4200/contrasena#${token}`,
    );

    await post('password/reset', { token, password: NEW_PASSWORD }).expect(204);
    await post('login', { email, password }).expect(401);
    await post('login', { email, password: NEW_PASSWORD }).expect(200);

    // Aviso del cambio, sin ningún enlace secreto.
    await settle();
    expect(sent).toHaveLength(2);
    expect(sent[1]!.to).toBe(email);
    expect(sent[1]!.text).not.toMatch(/#/);
  });

  it('responde igual si el email no tiene cuenta, y no manda nada', async () => {
    const { email } = await register();
    const known = await post('password/forgot', { email }).expect(202);
    const unknown = await post('password/forgot', {
      email: 'nadie@ejemplo.com',
    }).expect(202);
    await settle();

    expect(unknown.text).toBe(known.text);
    expect(sent.map((message) => message.to)).toEqual([email]);
  });

  it('ignora el header Host al armar el enlace', async () => {
    const { email } = await register();
    await post('password/forgot', { email })
      .set('Host', 'evil.example')
      .set('X-Forwarded-Host', 'evil.example')
      .expect(202);
    await settle();
    expect(sent[0]!.text).not.toContain('evil.example');
  });

  it('guarda solo el hash del token', async () => {
    const { email } = await register();
    const token = await requestToken(email);
    const [row] = await ctx.admin.passwordReset.findMany();
    expect(
      Buffer.from(row!.tokenHash).equals(
        createHash('sha256').update(token).digest(),
      ),
    ).toBe(true);
  });

  it('cierra todas las sesiones de la cuenta, y ninguna de otra', async () => {
    const ana = await register();
    const bruno = await register();
    const token = await requestToken(ana.email);
    await post('password/reset', { token, password: NEW_PASSWORD }).expect(204);

    const me = (session: string) =>
      request(http).get('/api/v1/me').set('Cookie', cookie(session));
    await me(ana.session).expect(401);
    await me(bruno.session).expect(200);
    await post('login', {
      email: bruno.email,
      password: bruno.password,
    }).expect(200);
  });

  it('cierra la sesión del navegador aunque sea de otra cuenta', async () => {
    const ana = await register();
    const bruno = await register();
    const token = await requestToken(ana.email);
    const res = await post('password/reset', { token, password: NEW_PASSWORD })
      .set('Cookie', cookie(bruno.session))
      .expect(204);
    expect(setCookieHeader(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
    await request(http)
      .get('/api/v1/me')
      .set('Cookie', cookie(bruno.session))
      .expect(401);
  });

  it('el enlace sirve una sola vez y al usarlo se anulan los demás', async () => {
    const { email } = await register();
    const first = await requestToken(email);
    const second = await requestToken(email);
    await post('password/reset', {
      token: first,
      password: NEW_PASSWORD,
    }).expect(204);

    for (const token of [first, second]) {
      const res = await post('password/reset', {
        token,
        password: 'otra clave distinta',
      }).expect(410);
      expect(res.body.error.code).toBe('RESET_LINK_INVALID');
    }
    await post('login', { email, password: NEW_PASSWORD }).expect(200);
  });

  it('dos usos simultáneos del mismo enlace: uno solo cambia la contraseña', async () => {
    const { email } = await register();
    const token = await requestToken(email);
    const results = await Promise.all(
      ['clave simultánea uno', 'clave simultánea dos'].map(
        async (password) => ({
          password,
          status: (await post('password/reset', { token, password })).status,
        }),
      ),
    );
    expect(results.map((r) => r.status)).toEqual(
      expect.arrayContaining([204, 410]),
    );
    for (const { password, status } of results) {
      await post('login', { email, password }).expect(
        status === 204 ? 200 : 401,
      );
    }
  });

  it('rechaza un enlace vencido, inventado o incompleto', async () => {
    const { email, password } = await register();
    const token = await requestToken(email);
    await ctx.admin.$executeRawUnsafe(
      `UPDATE password_resets SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 second'`,
    );
    for (const bad of [token, 'A'.repeat(43), 'corto', '']) {
      const res = await post('password/reset', {
        token: bad,
        password: NEW_PASSWORD,
      }).expect(410);
      expect(res.body.error.code).toBe('RESET_LINK_INVALID');
    }
    await post('login', { email, password }).expect(200);
  });

  it('una contraseña corta no gasta el enlace', async () => {
    const { email } = await register();
    const token = await requestToken(email);
    const res = await post('password/reset', {
      token,
      password: 'corta',
    }).expect(422);
    expect(res.body.error.details.fields).toHaveProperty('password');
    await post('password/reset', { token, password: NEW_PASSWORD }).expect(204);
  });

  it('como mucho 3 enlaces vigentes por cuenta, también con pedidos simultáneos', async () => {
    const { email } = await register();
    await Promise.all(
      Array.from({ length: 6 }, () =>
        post('password/forgot', { email }).expect(202),
      ),
    );
    await settle();
    expect(sent).toHaveLength(3);

    // Los que ya se mandaron siguen sirviendo.
    await post('password/reset', {
      token: tokenIn(sent[0]!),
      password: NEW_PASSWORD,
    }).expect(204);
  });

  it('si el envío falla, la respuesta no cambia', async () => {
    const { email } = await register();
    vi.spyOn(mailer, 'send').mockRejectedValueOnce(new Error('sin servicio'));
    await post('password/forgot', { email }).expect(202);
    await settle();
  });

  it('sin proveedor de email lo dice, tenga o no cuenta', async () => {
    const { email } = await register();
    vi.spyOn(mailer, 'available', 'get').mockReturnValue(false);
    for (const address of [email, 'nadie@ejemplo.com']) {
      const res = await post('password/forgot', { email: address }).expect(503);
      expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    }
    expect(await ctx.admin.passwordReset.count()).toBe(0);
  });

  it('las rutas de la web para recuperar la contraseña no pueden ser una empresa', async () => {
    for (const slug of ['recuperar', 'contrasena']) {
      const res = await post('register', registration({ slug })).expect(409);
      expect(res.body.error.code).toBe('SLUG_TAKEN');
    }
  });
});

function tokenIn(message: MailMessage): string {
  return /#([A-Za-z0-9_-]{43})/.exec(message.text)![1]!;
}
