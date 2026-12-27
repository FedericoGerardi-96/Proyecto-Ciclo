import request from 'supertest';
import type { App } from 'supertest/types.js';
import { LOGO_MAX_BYTES } from '../../src/modules/tenants/logo-image.js';
import { ScopedDb } from '../../src/prisma/scoped-db.js';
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

/** PNG real de 1×1. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
/** El mismo PNG con otro contenido al final: otra versión. */
const OTHER_PNG = Buffer.concat([PNG, Buffer.from('x')]);

describe('Logo de la empresa (integración con PostgreSQL)', () => {
  let ctx: TestApp;
  let http: App;
  let ana: string; // propietaria de ClimaSur
  let bruno: string; // propietario de TecnoFix

  beforeAll(async () => {
    ctx = await createTestApp();
    http = ctx.app.getHttpServer() as App;
  });
  afterAll(() => ctx.app.close());

  const register = async (slug: string) =>
    sessionTokenFrom(
      await request(http).post('/api/v1/auth/register').send(registration({ slug })).expect(201),
    )!;

  beforeEach(async () => {
    await resetDatabase(ctx.admin);
    ana = await register('climasur');
    bruno = await register('tecnofix');
  });

  const call = (method: 'get' | 'put' | 'delete', token: string, tenant: string, path = '/logo') =>
    request(http)[method](`/api/v1/tenants/current${path}`).set('Cookie', cookie(token)).set('X-Tenant', tenant);
  const upload = (token: string, tenant: string, body: Buffer, type = 'image/png') =>
    call('put', token, tenant).set('Content-Type', type).send(body);

  it('se sube, lo ven los miembros, se reemplaza y se quita', async () => {
    await call('get', ana, 'climasur').expect(404).expect((r) => expect(r.body.error.code).toBe('LOGO_NOT_FOUND'));

    const first = await upload(ana, 'climasur', PNG).expect(200);
    expect(first.body.settings.logoVersion).toMatch(/^[0-9a-f]{64}$/);

    const { email } = await addMember(ctx, { tenantSlug: 'climasur', role: 'TECHNICIAN' });
    const technician = sessionTokenFrom(
      await request(http).post('/api/v1/auth/login').send({ email, password: MEMBER_PASSWORD }).expect(200),
    )!;
    const image = await call('get', technician, 'climasur').expect(200);
    expect(image.headers['content-type']).toBe('image/png');
    expect(image.headers['x-content-type-options']).toBe('nosniff');
    expect(image.headers['cache-control']).toBe('no-store');
    expect(PNG.equals(image.body as Buffer)).toBe(true);

    const second = await upload(ana, 'climasur', OTHER_PNG).expect(200);
    expect(second.body.settings.logoVersion).not.toBe(first.body.settings.logoVersion);
    expect(await ctx.admin.tenantLogo.count()).toBe(1);

    const removed = await call('delete', ana, 'climasur').expect(200);
    expect(removed.body.settings.logoVersion).toBeNull();
    await call('delete', ana, 'climasur').expect(200);
    await call('get', ana, 'climasur').expect(404);
  });

  it.each(['COORDINATOR', 'TECHNICIAN'] as const)('%s no lo puede cambiar ni quitar', async (role) => {
    await upload(ana, 'climasur', PNG).expect(200);
    const { email } = await addMember(ctx, { tenantSlug: 'climasur', role });
    const token = sessionTokenFrom(
      await request(http).post('/api/v1/auth/login').send({ email, password: MEMBER_PASSWORD }).expect(200),
    )!;
    await upload(token, 'climasur', OTHER_PNG).expect(403);
    await call('delete', token, 'climasur').expect(403);
    expect(PNG.equals((await ctx.admin.tenantLogo.findFirstOrThrow()).content)).toBe(true);
  });

  it('otra empresa no lo ve ni lo toca, ni siquiera con una consulta sin filtro', async () => {
    await upload(ana, 'climasur', PNG).expect(200);
    await call('get', bruno, 'climasur').expect(404).expect((r) => expect(r.body.error.code).toBe('TENANT_NOT_FOUND'));
    await upload(bruno, 'climasur', OTHER_PNG).expect(404);
    await call('delete', bruno, 'climasur').expect(404);
    await call('get', bruno, 'tecnofix').expect(404).expect((r) => expect(r.body.error.code).toBe('LOGO_NOT_FOUND'));

    const tecnoFix = await ctx.admin.tenant.findUniqueOrThrow({
      where: { slug: 'tecnofix' },
      include: { memberships: true },
    });
    const scope = { tenantId: tecnoFix.id, userId: tecnoFix.memberships[0]!.userId };
    const db = ctx.app.get(ScopedDb);
    expect(await db.forTenant(scope, (tx) => tx.tenantLogo.count())).toBe(0);
    expect(await db.forTenant(scope, (tx) => tx.tenantLogo.deleteMany())).toEqual({ count: 0 });
    expect(await ctx.admin.tenantLogo.count()).toBe(1);
  });

  it('rechaza lo que no es una imagen admitida, aunque diga serlo', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    for (const [body, type] of [
      [svg, 'image/svg+xml'],
      [svg, 'image/png'],
      [PNG, 'application/octet-stream'],
    ] as const) {
      const res = await upload(ana, 'climasur', body, type).expect(422);
      expect(res.body.error.code).toBe('LOGO_INVALID');
    }
    expect(await ctx.admin.tenantLogo.count()).toBe(0);
  });

  it('rechaza una imagen con demasiados píxeles o demasiado pesada', async () => {
    const huge = Buffer.from(PNG);
    huge.writeUInt32BE(30_000, 16);
    const pixels = await upload(ana, 'climasur', huge).expect(422);
    expect(pixels.body.error.code).toBe('LOGO_TOO_LARGE');

    const heavy = await upload(ana, 'climasur', Buffer.concat([PNG, Buffer.alloc(LOGO_MAX_BYTES)])).expect(413);
    expect(heavy.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    // Justo en el límite entra.
    await upload(ana, 'climasur', Buffer.concat([PNG, Buffer.alloc(LOGO_MAX_BYTES - PNG.length)])).expect(200);
  });
});
