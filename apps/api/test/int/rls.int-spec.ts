import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { AppConfig } from '../../src/config/app-config.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { ScopedDb } from '../../src/prisma/scoped-db.js';
import { addMember, createTestApp, registration, resetDatabase, type TestApp } from './helpers.js';
import { TEST_DATABASE_URL, TEST_MIGRATION_DATABASE_URL } from './test-database.js';

/**
 * Row-Level Security como segunda barrera (ADR-004, capa 3; especificación
 * §3.4 y §15.2.5). Se prueba con el mismo rol y el mismo pool que usa la API,
 * sin pasar por los filtros de la capa de aplicación: si una consulta olvida
 * filtrar por empresa, la base igual no devuelve datos ajenos.
 */
describe('Row-Level Security (integración con PostgreSQL)', () => {
  let ctx: TestApp;
  let db: ScopedDb;

  interface Company {
    tenantId: string;
    userId: string;
  }
  let climaSur: Company; // Ana, propietaria
  let tecnoFix: Company; // Bruno, propietario

  beforeAll(async () => {
    ctx = await createTestApp();
    db = ctx.app.get(ScopedDb);
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  const register = async (slug: string, email: string): Promise<Company> => {
    const http = ctx.app.getHttpServer() as App;
    await request(http)
      .post('/api/v1/auth/register')
      .send(registration({ slug, email }))
      .expect(201);
    const membership = await ctx.admin.tenantMembership.findFirstOrThrow({
      where: { tenant: { slug } },
      select: { tenantId: true, userId: true },
    });
    return membership;
  };

  beforeEach(async () => {
    await resetDatabase(ctx.admin);
    climaSur = await register('climasur', 'ana@climasur.com');
    tecnoFix = await register('tecnofix', 'bruno@tecnofix.com');
  });

  describe('rol de la API', () => {
    it('no es superusuario, no tiene BYPASSRLS y no es dueño de las tablas', async () => {
      const [role] = await ctx.prisma.$queryRaw<
        { user: string; superuser: boolean; bypass: boolean; member: boolean; owner: boolean }[]
      >`
        SELECT current_user AS user, r.rolsuper AS superuser, r.rolbypassrls AS bypass,
               pg_has_role(current_user, 'ciclo_app', 'MEMBER') AS member,
               pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE relname = 'tenants'), 'USAGE') AS owner
        FROM pg_roles r WHERE r.rolname = current_user`;
      expect(role).toEqual({ user: 'ciclo_api', superuser: false, bypass: false, member: true, owner: false });
    });

    it('toda tabla con tenant_id tiene RLS activado y al menos una política', async () => {
      // Red de seguridad para tablas futuras: olvidar RLS en una migración rompe este test.
      const tables = await ctx.admin.$queryRaw<{ table: string; rls: boolean; policies: number }[]>`
        SELECT c.relname AS table, c.relrowsecurity AS rls,
               (SELECT count(*)::int FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policies
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
        WHERE c.relkind = 'r'
          AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped)
        ORDER BY c.relname`;

      expect(tables.map((t) => t.table)).toEqual(
        expect.arrayContaining(['customer_sites', 'customers', 'equipment', 'tenant_memberships', 'tenant_settings']),
      );
      expect(tables.filter((t) => !t.rls || t.policies === 0)).toEqual([]);
    });

    it('la API no arranca si se conecta con un rol que saltea RLS', async () => {
      const privileged = new PrismaService({ databaseUrl: TEST_MIGRATION_DATABASE_URL } as AppConfig);
      try {
        await expect(privileged.onModuleInit()).rejects.toThrow(/saltea Row-Level Security/);
      } finally {
        await privileged.$disconnect();
      }
    });
  });

  describe('sin contexto', () => {
    it('no se ve ninguna fila de las tablas con RLS', async () => {
      expect(await ctx.admin.tenant.count()).toBe(2);

      expect(await ctx.prisma.tenant.count()).toBe(0);
      expect(await ctx.prisma.tenantSettings.count()).toBe(0);
      expect(await ctx.prisma.tenantMembership.count()).toBe(0);
    });

    it('no se puede escribir en ninguna empresa', async () => {
      const updated = await ctx.prisma.tenantSettings.updateMany({ data: { primaryColor: '#000000' } });
      expect(updated.count).toBe(0);
      await expect(
        ctx.prisma.tenantMembership.create({
          data: { tenantId: climaSur.tenantId, userId: tecnoFix.userId, role: 'OWNER' },
        }),
      ).rejects.toThrow(/row-level security/i);
    });
  });

  describe('con la empresa activa', () => {
    it('solo se ven sus datos, aunque la consulta no filtre por empresa', async () => {
      const seen = await db.forTenant(climaSur, async (tx) => ({
        tenants: await tx.tenant.findMany({ select: { id: true } }),
        settings: await tx.tenantSettings.findMany({ select: { tenantId: true } }),
        memberships: await tx.tenantMembership.findMany({ select: { tenantId: true } }),
        foreign: await tx.tenant.findUnique({ where: { id: tecnoFix.tenantId } }),
      }));

      expect(seen.tenants).toEqual([{ id: climaSur.tenantId }]);
      expect(seen.settings).toEqual([{ tenantId: climaSur.tenantId }]);
      expect(seen.memberships).toEqual([{ tenantId: climaSur.tenantId }]);
      expect(seen.foreign).toBeNull();
    });

    it('no puede modificar datos de otra empresa', async () => {
      const result = await db.forTenant(climaSur, async (tx) => ({
        settings: await tx.tenantSettings.updateMany({
          where: { tenantId: tecnoFix.tenantId },
          data: { primaryColor: '#000000' },
        }),
        tenant: await tx.tenant.updateMany({ where: { id: tecnoFix.tenantId }, data: { name: 'Hackeada' } }),
        memberships: await tx.tenantMembership.deleteMany({ where: { tenantId: tecnoFix.tenantId } }),
      }));
      expect(result).toEqual({ settings: { count: 0 }, tenant: { count: 0 }, memberships: { count: 0 } });

      const tecno = await ctx.admin.tenant.findUniqueOrThrow({
        where: { id: tecnoFix.tenantId },
        select: { name: true, settings: { select: { primaryColor: true } }, _count: { select: { memberships: true } } },
      });
      expect(tecno.name).not.toBe('Hackeada');
      expect(tecno.settings?.primaryColor).toBe('#0F766E');
      expect(tecno._count.memberships).toBe(1);
    });

    it('no puede insertar ni mover filas hacia otra empresa', async () => {
      await expect(
        db.forTenant(climaSur, (tx) =>
          tx.tenantMembership.create({
            data: { tenantId: tecnoFix.tenantId, userId: climaSur.userId, role: 'OWNER' },
          }),
        ),
      ).rejects.toThrow(/row-level security/i);

      await expect(
        db.forTenant(climaSur, (tx) =>
          tx.tenantMembership.updateMany({
            where: { tenantId: climaSur.tenantId },
            data: { tenantId: tecnoFix.tenantId },
          }),
        ),
      ).rejects.toThrow(/row-level security/i);
    });
  });

  describe('con contexto de usuario', () => {
    it('ve sus membresías y sus empresas, no a los otros miembros', async () => {
      // Ana también es técnica en TecnoFix.
      await addMember(ctx, { tenantSlug: 'tecnofix', role: 'TECHNICIAN', email: 'ana@climasur.com' });

      const seen = await db.forUser(climaSur.userId, async (tx) => ({
        memberships: await tx.tenantMembership.findMany({ select: { userId: true } }),
        tenants: await tx.tenant.count(),
        settings: await tx.tenantSettings.count(),
        // La marca de sus empresas se lee (selector de empresa), pero no se modifica sin la empresa activa.
        updated: await tx.tenantSettings.updateMany({ data: { primaryColor: '#000000' } }),
      }));

      expect(seen.memberships).toEqual([{ userId: climaSur.userId }, { userId: climaSur.userId }]);
      expect(seen.tenants).toBe(2);
      expect(seen.settings).toBe(2);
      expect(seen.updated.count).toBe(0);
    });

    it('no ve la marca de empresas a las que no pertenece', async () => {
      const settings = await db.forUser(tecnoFix.userId, (tx) => tx.tenantSettings.findMany({ select: { tenantId: true } }));
      expect(settings).toEqual([{ tenantId: tecnoFix.tenantId }]);
    });
  });

  describe('pool de conexiones', () => {
    it('el contexto no queda pegado a la conexión al terminar la transacción', async () => {
      // Una sola conexión, con el rol de la API: la reutilización es segura.
      const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
      await client.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [climaSur.tenantId]);
        const inside = await client.query('SELECT count(*)::int AS n FROM tenants');
        await client.query('COMMIT');
        const after = await client.query('SELECT count(*)::int AS n FROM tenants');

        expect(inside.rows[0]).toEqual({ n: 1 });
        expect(after.rows[0]).toEqual({ n: 0 });
      } finally {
        await client.end();
      }
    });

    it('alternando empresas en paralelo, cada transacción ve solo la suya', async () => {
      const companies = [climaSur, tecnoFix];
      const runs = Array.from({ length: 40 }, async (_, i) => {
        if (i % 5 === 4) {
          // Consultas sin contexto intercaladas en el mismo pool.
          return { expected: [], seen: (await ctx.prisma.tenant.findMany({ select: { id: true } })).map((t) => t.id) };
        }
        const company = companies[i % 2]!;
        const seen = await db.forTenant(company, async (tx) => {
          const tenants = await tx.tenant.findMany({ select: { id: true } });
          const settings = await tx.tenantSettings.findMany({ select: { tenantId: true } });
          return [...tenants.map((t) => t.id), ...settings.map((s) => s.tenantId)];
        });
        return { expected: [company.tenantId, company.tenantId], seen };
      });

      for (const { expected, seen } of await Promise.all(runs)) {
        expect(seen).toEqual(expected);
      }
    });
  });
});
