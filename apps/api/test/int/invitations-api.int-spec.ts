import request from 'supertest';
import type { App } from 'supertest/types.js';
import { hashInvitationToken } from '../../src/modules/invitations/invitation-token.js';
import {
  addMember,
  cookie,
  createTestApp,
  MEMBER_PASSWORD,
  registration,
  resetDatabase,
  sessionTokenFrom,
  type TestApp,
} from './helpers.js';

/**
 * Invitaciones al personal por enlace (ADR-006). Escenario: ClimaSur (Ana
 * propietaria, un coordinador y un técnico) y Frío Norte (Bruno propietario).
 */
describe('Invitaciones al personal (integración con PostgreSQL)', () => {
  let ctx: TestApp;
  let http: App;

  let ana: string;
  let bruno: string;
  let coordinator: string;
  let technician: string;
  let technicianEmail: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    http = ctx.app.getHttpServer() as App;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  const login = async (
    email: string,
    password = MEMBER_PASSWORD,
  ): Promise<string> =>
    sessionTokenFrom(
      await request(http)
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(200),
    )!;

  const api = (token = ana, tenant = 'climasur') => ({
    get: (path: string) =>
      request(http)
        .get(`/api/v1${path}`)
        .set('Cookie', cookie(token))
        .set('X-Tenant', tenant),
    post: (path: string, body: object = {}) =>
      request(http)
        .post(`/api/v1${path}`)
        .set('Cookie', cookie(token))
        .set('X-Tenant', tenant)
        .send(body),
    patch: (path: string, body: object) =>
      request(http)
        .patch(`/api/v1${path}`)
        .set('Cookie', cookie(token))
        .set('X-Tenant', tenant)
        .send(body),
    delete: (path: string) =>
      request(http)
        .delete(`/api/v1${path}`)
        .set('Cookie', cookie(token))
        .set('X-Tenant', tenant),
  });

  /** Enlace público, con o sin sesión. */
  const link = (path: 'preview' | 'accept', body: object, session?: string) => {
    const req = request(http).post(`/api/v1/invitations/${path}`);
    if (session) req.set('Cookie', cookie(session));
    return req.send(body);
  };

  const invite = async (email: string, role = 'TECHNICIAN', client = api()) =>
    (
      await client
        .post('/tenants/current/invitations', { email, role })
        .expect(201)
    ).body as {
      invitation: { id: string; email: string; role: string; expired: boolean };
      token: string;
    };

  beforeEach(async () => {
    await resetDatabase(ctx.admin);
    const climaSur = registration({
      companyName: 'ClimaSur',
      slug: 'climasur',
      email: 'ana@climasur.com',
    });
    const frioNorte = registration({
      companyName: 'Frío Norte',
      slug: 'frionorte',
      email: 'bruno@frionorte.com',
    });
    ana = sessionTokenFrom(
      await request(http)
        .post('/api/v1/auth/register')
        .send(climaSur)
        .expect(201),
    )!;
    bruno = sessionTokenFrom(
      await request(http)
        .post('/api/v1/auth/register')
        .send(frioNorte)
        .expect(201),
    )!;
    coordinator = await login(
      (await addMember(ctx, { tenantSlug: 'climasur', role: 'COORDINATOR' }))
        .email,
    );
    technicianEmail = (
      await addMember(ctx, { tenantSlug: 'climasur', role: 'TECHNICIAN' })
    ).email;
    technician = await login(technicianEmail);
  });

  describe('administración', () => {
    it('el propietario invita; el enlace se muestra una vez y la base guarda solo su hash', async () => {
      const { invitation, token } = await invite('  Diego@ClimaSur.com ');
      expect(invitation).toMatchObject({
        email: 'diego@climasur.com',
        role: 'TECHNICIAN',
        expired: false,
      });
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

      const row = await ctx.admin.tenantInvitation.findUniqueOrThrow({
        where: { id: invitation.id },
      });
      expect(Buffer.from(row.tokenHash)).toEqual(
        Buffer.from(hashInvitationToken(token)),
      );
      expect(
        Math.abs(
          row.expiresAt.getTime() - row.createdAt.getTime() - 7 * 86_400_000,
        ),
      ).toBeLessThan(5_000);

      const list = await api().get('/tenants/current/invitations').expect(200);
      expect(list.body).toHaveLength(1);
      expect(JSON.stringify(list.body)).not.toContain(token);
      // El coordinador ve las pendientes, pero no las administra.
      await api(coordinator).get('/tenants/current/invitations').expect(200);
    });

    it('solo el propietario invita, regenera, anula y cambia accesos', async () => {
      const { invitation } = await invite('diego@climasur.com');
      for (const token of [coordinator, technician]) {
        await api(token)
          .post('/tenants/current/invitations', {
            email: 'x@y.com',
            role: 'TECHNICIAN',
          })
          .expect(403);
        await api(token)
          .post(`/tenants/current/invitations/${invitation.id}/link`)
          .expect(403);
        await api(token)
          .delete(`/tenants/current/invitations/${invitation.id}`)
          .expect(403);
      }
      await api(technician).get('/tenants/current/invitations').expect(403);
      const members = (await api().get('/tenants/current/members').expect(200))
        .body as { id: string; role: string }[];
      const tech = members.find((m) => m.role === 'TECHNICIAN')!;
      await api(coordinator)
        .patch(`/tenants/current/members/${tech.id}`, { status: 'DISABLED' })
        .expect(403);
    });

    it('no invita como propietario, ni a un miembro, ni dos veces al mismo email', async () => {
      await api()
        .post('/tenants/current/invitations', {
          email: 'otro@x.com',
          role: 'OWNER',
        })
        .expect(422);
      await api()
        .post('/tenants/current/invitations', {
          email: 'no-es-email',
          role: 'TECHNICIAN',
        })
        .expect(422);

      const member = await api().post('/tenants/current/invitations', {
        email: technicianEmail,
        role: 'COORDINATOR',
      });
      expect(member.status).toBe(409);
      expect(member.body.error.code).toBe('ALREADY_MEMBER');

      const { invitation } = await invite('diego@climasur.com');
      const twice = await api().post('/tenants/current/invitations', {
        email: 'diego@climasur.com',
        role: 'COORDINATOR',
      });
      expect(twice.status).toBe(409);
      expect(twice.body.error).toMatchObject({
        code: 'INVITATION_PENDING',
        details: { invitationId: invitation.id },
      });

      // Otra empresa puede invitar al mismo email.
      await invite('diego@climasur.com', 'TECHNICIAN', api(bruno, 'frionorte'));
    });

    it('dos altas simultáneas para el mismo email crean una sola invitación', async () => {
      const results = await Promise.all(
        [1, 2, 3].map(() =>
          api().post('/tenants/current/invitations', {
            email: 'diego@climasur.com',
            role: 'TECHNICIAN',
          }),
        ),
      );
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 409, 409,
      ]);
      expect(await ctx.admin.tenantInvitation.count()).toBe(1);
    });

    it('un enlace nuevo invalida el anterior y renueva el vencimiento', async () => {
      const first = await invite('diego@climasur.com');
      await ctx.admin.tenantInvitation.update({
        where: { id: first.invitation.id },
        data: {
          createdAt: new Date(Date.now() - 9 * 86_400_000),
          expiresAt: new Date(Date.now() - 86_400_000),
        },
      });
      expect(
        (await api().get('/tenants/current/invitations').expect(200)).body[0]
          .expired,
      ).toBe(true);

      const second = (
        await api()
          .post(`/tenants/current/invitations/${first.invitation.id}/link`)
          .expect(201)
      ).body;
      expect(second.token).not.toBe(first.token);
      expect(second.invitation.expired).toBe(false);

      expect(
        (await link('preview', { token: first.token })).body.error.code,
      ).toBe('INVITATION_NOT_FOUND');
      await link('preview', { token: second.token }).expect(200);
    });

    it('anular deja el enlace sin efecto y la invitación fuera de la lista', async () => {
      const { invitation, token } = await invite('diego@climasur.com');
      await api()
        .delete(`/tenants/current/invitations/${invitation.id}`)
        .expect(204);
      await api()
        .delete(`/tenants/current/invitations/${invitation.id}`)
        .expect(404);
      await api()
        .post(`/tenants/current/invitations/${invitation.id}/link`)
        .expect(404);

      expect((await api().get('/tenants/current/invitations')).body).toEqual(
        [],
      );
      const gone = await link('preview', { token }).expect(410);
      expect(gone.body.error.code).toBe('INVITATION_REVOKED');

      const row = await ctx.admin.tenantInvitation.findUniqueOrThrow({
        where: { id: invitation.id },
      });
      expect(row.revokedByMembershipId).not.toBeNull();
      // Anulada, se puede volver a invitar.
      await invite('diego@climasur.com');
    });
  });

  describe('aislamiento entre empresas', () => {
    it('el propietario de otra empresa no ve, no regenera ni anula invitaciones ajenas', async () => {
      const { invitation } = await invite('diego@climasur.com');
      const foreign = api(bruno, 'frionorte');

      expect(
        (await foreign.get('/tenants/current/invitations').expect(200)).body,
      ).toEqual([]);
      await foreign
        .post(`/tenants/current/invitations/${invitation.id}/link`)
        .expect(404);
      await foreign
        .delete(`/tenants/current/invitations/${invitation.id}`)
        .expect(404);
      // Cambiar el header a la empresa ajena no da acceso.
      await api(bruno, 'climasur')
        .get('/tenants/current/invitations')
        .expect(404);

      const row = await ctx.admin.tenantInvitation.findUniqueOrThrow({
        where: { id: invitation.id },
      });
      expect(row.revokedAt).toBeNull();
    });

    it('con RLS, el contexto de un token solo deja leer esa invitación', async () => {
      const a = await invite('diego@climasur.com');
      await invite(
        'marta@frionorte.com',
        'COORDINATOR',
        api(bruno, 'frionorte'),
      );
      const hashHex = Buffer.from(hashInvitationToken(a.token)).toString('hex');

      const visible = await ctx.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.invitation_token_hash', ${hashHex}, true)`;
        return tx.tenantInvitation.findMany({ select: { email: true } });
      });
      expect(visible).toEqual([{ email: 'diego@climasur.com' }]);

      const updated = await ctx.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.invitation_token_hash', ${hashHex}, true)`;
        return tx.tenantInvitation.updateMany({
          data: { acceptedAt: new Date() },
        });
      });
      expect(updated.count).toBe(0);

      const none = await ctx.prisma.$transaction((tx) =>
        tx.tenantInvitation.findMany(),
      );
      expect(none).toEqual([]);
    });
  });

  describe('enlace público', () => {
    it('la vista previa muestra la empresa, el rol y quién invita', async () => {
      const { token } = await invite('diego@climasur.com');
      const res = await link('preview', { token }).expect(200);
      expect(res.body).toMatchObject({
        tenant: {
          name: 'ClimaSur',
          slug: 'climasur',
          primaryColor: '#0F766E',
          primaryContrastColor: '#FFFFFF',
        },
        email: 'diego@climasur.com',
        role: 'TECHNICIAN',
        accountExists: false,
        signedInAsInvitee: false,
      });
      expect(res.body.invitedBy).toEqual(expect.any(String));
    });

    it('un token inexistente o mal formado responde lo mismo', async () => {
      const missing = await link('preview', { token: 'A'.repeat(43) }).expect(
        404,
      );
      const malformed = await link('preview', { token: '../../x' }).expect(404);
      expect(missing.body.error.code).toBe('INVITATION_NOT_FOUND');
      expect(malformed.body.error.code).toBe('INVITATION_NOT_FOUND');
    });

    it('sin cuenta: crea la cuenta con nombre y contraseña, suma la membresía e inicia sesión', async () => {
      const { token } = await invite('diego@climasur.com');

      const invalid = await link('accept', { token, password: 'corta' }).expect(
        422,
      );
      expect(Object.keys(invalid.body.error.details.fields).sort()).toEqual([
        'displayName',
        'password',
      ]);

      const res = await link('accept', {
        token,
        displayName: ' Diego Ruiz ',
        password: 'clave-de-diego-1',
      }).expect(200);
      expect(res.body.slug).toBe('climasur');
      expect(res.body.user).toMatchObject({
        email: 'diego@climasur.com',
        displayName: 'Diego Ruiz',
      });
      expect(res.body.memberships).toEqual([
        expect.objectContaining({ role: 'TECHNICIAN' }),
      ]);

      const session = sessionTokenFrom(res)!;
      await api(session).get('/my-visits').expect(200);
      await login('diego@climasur.com', 'clave-de-diego-1');

      // Un solo uso.
      const reused = await link('accept', {
        token,
        displayName: 'Otro',
        password: 'otra-clave-123',
      }).expect(410);
      expect(reused.body.error.code).toBe('INVITATION_ACCEPTED');
      expect((await api().get('/tenants/current/invitations')).body).toEqual(
        [],
      );
    });

    it('con cuenta y sin su sesión: pide su contraseña; el enlace solo no alcanza', async () => {
      const { token } = await invite('bruno@frionorte.com', 'COORDINATOR');
      const preview = await link('preview', { token }).expect(200);
      expect(preview.body.accountExists).toBe(true);

      await link('accept', { token }).expect(422);
      const wrong = await link('accept', {
        token,
        password: 'no-es-la-clave',
      }).expect(401);
      expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
      // Mandar un nombre no crea otra cuenta ni pisa la existente.
      await link('accept', {
        token,
        displayName: 'Impostor',
        password: 'clave-nueva-123',
      }).expect(401);

      const res = await link(
        'accept',
        { token, password: 'clave-segura-123' },
        technician,
      ).expect(200);
      expect(
        res.body.memberships
          .map((m: { tenant: { slug: string } }) => m.tenant.slug)
          .sort(),
      ).toEqual(['climasur', 'frionorte']);
      expect(res.body.user.displayName).not.toBe('Impostor');
      // Inicia sesión como Bruno y revoca la sesión que traía el navegador (la del técnico).
      expect(sessionTokenFrom(res)).toBeDefined();
      await api(technician).get('/my-visits').expect(401);
    });

    it('con la sesión de la cuenta invitada: acepta sin contraseña y conserva la sesión', async () => {
      const { token } = await invite('bruno@frionorte.com', 'COORDINATOR');
      expect(
        (await link('preview', { token }, bruno).expect(200)).body
          .signedInAsInvitee,
      ).toBe(true);

      const res = await link('accept', { token }, bruno).expect(200);
      expect(sessionTokenFrom(res)).toBeUndefined();
      await api(bruno, 'climasur').get('/tenants/current/members').expect(200);
      await api(bruno, 'frionorte').get('/tenants/current').expect(200);
    });

    it('vencida, o de una empresa suspendida, no se acepta', async () => {
      const expired = await invite('diego@climasur.com');
      await ctx.admin.tenantInvitation.update({
        where: { id: expired.invitation.id },
        data: {
          createdAt: new Date(Date.now() - 9 * 86_400_000),
          expiresAt: new Date(Date.now() - 1000),
        },
      });
      const res = await link('accept', {
        token: expired.token,
        displayName: 'Diego',
        password: 'clave-de-diego-1',
      });
      expect(res.status).toBe(410);
      expect(res.body.error.code).toBe('INVITATION_EXPIRED');
      expect(
        await ctx.admin.user.count({ where: { email: 'diego@climasur.com' } }),
      ).toBe(0);

      const other = await invite('marta@climasur.com');
      await ctx.admin.tenant.update({
        where: { slug: 'climasur' },
        data: { status: 'SUSPENDED' },
      });
      const suspended = await link('preview', { token: other.token }).expect(
        403,
      );
      expect(suspended.body.error.code).toBe('TENANT_SUSPENDED');
    });

    it('dos aceptaciones simultáneas crean una sola cuenta y una sola membresía', async () => {
      const { token } = await invite('diego@climasur.com');
      const results = await Promise.all(
        [1, 2, 3].map(() =>
          link('accept', {
            token,
            displayName: 'Diego Ruiz',
            password: 'clave-de-diego-1',
          }),
        ),
      );
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(results.every((r) => [200, 409, 410].includes(r.status))).toBe(
        true,
      );
      expect(
        await ctx.admin.user.count({ where: { email: 'diego@climasur.com' } }),
      ).toBe(1);
      expect(
        await ctx.admin.tenantMembership.count({
          where: { user: { email: 'diego@climasur.com' } },
        }),
      ).toBe(1);
    });

    it('quien ya es miembro (p. ej. sumado mientras la invitación estaba pendiente) no duplica la membresía', async () => {
      const { token } = await invite('bruno@frionorte.com', 'COORDINATOR');
      await addMember(ctx, {
        tenantSlug: 'climasur',
        role: 'TECHNICIAN',
        email: 'bruno@frionorte.com',
      });
      const res = await link('accept', { token }, bruno).expect(409);
      expect(res.body.error.code).toBe('ALREADY_MEMBER');
      const row = await ctx.admin.tenantInvitation.findFirstOrThrow();
      expect(row.acceptedAt).toBeNull();
    });
  });

  describe('quitar y devolver el acceso', () => {
    const memberId = async (role: string) =>
      (
        (await api().get('/tenants/current/members').expect(200)).body as {
          id: string;
          role: string;
        }[]
      ).find((m) => m.role === role)!.id;

    it('quitar el acceso corta el siguiente request; devolverlo lo restituye con el mismo rol', async () => {
      const id = await memberId('TECHNICIAN');
      await api(technician).get('/my-visits').expect(200);

      const disabled = await api()
        .patch(`/tenants/current/members/${id}`, { status: 'DISABLED' })
        .expect(200);
      expect(disabled.body).toMatchObject({
        status: 'DISABLED',
        role: 'TECHNICIAN',
      });
      await api(technician).get('/my-visits').expect(404);

      await api()
        .patch(`/tenants/current/members/${id}`, { status: 'ACTIVE' })
        .expect(200);
      await api(technician).get('/my-visits').expect(200);
    });

    it('no se cambia el acceso de un propietario, el propio ni el de otra empresa', async () => {
      const owner = await memberId('OWNER');
      const self = await api()
        .patch(`/tenants/current/members/${owner}`, { status: 'DISABLED' })
        .expect(403);
      expect(self.body.error.code).toBe('CANNOT_CHANGE_MEMBER');

      const id = await memberId('TECHNICIAN');
      await api(bruno, 'frionorte')
        .patch(`/tenants/current/members/${id}`, { status: 'DISABLED' })
        .expect(404);
      await api()
        .patch(`/tenants/current/members/${id}`, { status: 'INVITED' })
        .expect(422);
      await api(technician).get('/my-visits').expect(200);
    });
  });
});
