import request from 'supertest';
import type { App } from 'supertest/types.js';
import { Prisma } from '../../src/generated/prisma/client.js';
import { ScopedDb } from '../../src/prisma/scoped-db.js';
import { createTestApp, registration, resetDatabase, type TestApp } from './helpers.js';

/**
 * Modelo de clientes, sedes y equipos (Hito 2, incremento 1; especificación
 * §5.2, §11.3 y HU-02). Se prueba directo contra la base, con el rol y el
 * pool de la API: las garantías no dependen de que la API valide bien.
 */
describe('Clientes, sedes y equipos: modelo (integración con PostgreSQL)', () => {
  let ctx: TestApp;
  let db: ScopedDb;

  interface Company {
    tenantId: string;
    userId: string;
  }
  let climaSur: Company;
  let frioNorte: Company;

  beforeAll(async () => {
    ctx = await createTestApp();
    db = ctx.app.get(ScopedDb);
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  const register = async (slug: string): Promise<Company> => {
    await request(ctx.app.getHttpServer() as App)
      .post('/api/v1/auth/register')
      .send(registration({ slug }))
      .expect(201);
    return ctx.admin.tenantMembership.findFirstOrThrow({
      where: { tenant: { slug } },
      select: { tenantId: true, userId: true },
    });
  };

  /** Cliente con una sede, creado como lo haría la API (con la empresa activa). */
  const customerWithSite = (company: Company, name = 'Consorcio Rivadavia 1234') =>
    db.forTenant(company, async (tx) => {
      const customer = await tx.customer.create({
        data: { tenantId: company.tenantId, type: 'BUSINESS', displayName: name },
      });
      const site = await tx.customerSite.create({
        data: {
          tenantId: company.tenantId,
          customerId: customer.id,
          streetAddress: 'Av. Rivadavia 1234',
          locality: 'CABA',
        },
      });
      return { customer, site };
    });

  beforeEach(async () => {
    await resetDatabase(ctx.admin);
    climaSur = await register('climasur');
    frioNorte = await register('frionorte');
  });

  describe('HU-02: registrar un equipo', () => {
    it('acepta un equipo con solo el tipo (equipo viejo, datos incompletos)', async () => {
      const { site } = await customerWithSite(climaSur);
      const equipment = await db.forTenant(climaSur, (tx) =>
        tx.equipment.create({ data: { tenantId: climaSur.tenantId, customerSiteId: site.id, type: 'WINDOW' } }),
      );
      expect(equipment).toMatchObject({ type: 'WINDOW', brand: null, serialNumber: null, capacityValue: null });
    });

    it('el número de serie puede repetirse', async () => {
      const { site } = await customerWithSite(climaSur);
      const create = () =>
        db.forTenant(climaSur, (tx) =>
          tx.equipment.create({
            data: { tenantId: climaSur.tenantId, customerSiteId: site.id, type: 'SPLIT', serialNumber: 'SN-0001' },
          }),
        );
      await create();
      await expect(create()).resolves.toMatchObject({ serialNumber: 'SN-0001' });
    });

    it('llega del equipo al cliente a través de la sede', async () => {
      const { customer, site } = await customerWithSite(climaSur, 'Panadería La Espiga');
      await db.forTenant(climaSur, (tx) =>
        tx.equipment.create({
          data: {
            tenantId: climaSur.tenantId,
            customerSiteId: site.id,
            type: 'SPLIT',
            brand: 'Marca Demo',
            capacityValue: new Prisma.Decimal('3000'),
            capacityUnit: 'FRIGORIAS_H',
          },
        }),
      );

      const found = await db.forTenant(climaSur, (tx) =>
        tx.equipment.findFirstOrThrow({
          select: { capacityValue: true, site: { select: { customer: { select: { id: true, displayName: true } } } } },
        }),
      );
      expect(found.site.customer).toEqual({ id: customer.id, displayName: 'Panadería La Espiga' });
      expect(found.capacityValue?.toString()).toBe('3000');
    });
  });

  describe('integridad entre empresas (FK compuestas)', () => {
    it('una sede no puede colgar de un cliente de otra empresa', async () => {
      const { customer: foreign } = await customerWithSite(frioNorte);
      // Con el rol dueño (sin RLS): la que lo impide es la FK compuesta, no la política.
      await expect(
        ctx.admin.customerSite.create({
          data: { tenantId: climaSur.tenantId, customerId: foreign.id, streetAddress: 'Calle 1', locality: 'X' },
        }),
      ).rejects.toThrow(/foreign key|Foreign key constraint/i);
    });

    it('un equipo no puede ir en una sede de otra empresa', async () => {
      const { site: foreign } = await customerWithSite(frioNorte);
      await expect(
        ctx.admin.equipment.create({ data: { tenantId: climaSur.tenantId, customerSiteId: foreign.id, type: 'SPLIT' } }),
      ).rejects.toThrow(/foreign key|Foreign key constraint/i);
    });

    it('no se puede mover un equipo a otra empresa ni a una sede ajena', async () => {
      const { site } = await customerWithSite(climaSur);
      const { site: foreign } = await customerWithSite(frioNorte);
      const equipment = await ctx.admin.equipment.create({
        data: { tenantId: climaSur.tenantId, customerSiteId: site.id, type: 'SPLIT' },
      });

      await expect(
        ctx.admin.equipment.update({ where: { id: equipment.id }, data: { customerSiteId: foreign.id } }),
      ).rejects.toThrow(/foreign key|Foreign key constraint/i);
      await expect(
        ctx.admin.equipment.update({ where: { id: equipment.id }, data: { tenantId: frioNorte.tenantId } }),
      ).rejects.toThrow(/foreign key|Foreign key constraint/i);
    });

    it('no se borra un cliente con sedes ni una sede con equipos', async () => {
      const { customer, site } = await customerWithSite(climaSur);
      await ctx.admin.equipment.create({ data: { tenantId: climaSur.tenantId, customerSiteId: site.id, type: 'SPLIT' } });

      await expect(ctx.admin.customerSite.delete({ where: { id: site.id } })).rejects.toThrow(/foreign key|Foreign key constraint/i);
      await expect(ctx.admin.customer.delete({ where: { id: customer.id } })).rejects.toThrow(/foreign key|Foreign key constraint/i);
    });
  });

  describe('Row-Level Security', () => {
    it('cada empresa ve solo sus clientes, sedes y equipos, aunque la consulta no filtre', async () => {
      const own = await customerWithSite(climaSur);
      await customerWithSite(frioNorte);
      await ctx.admin.equipment.create({ data: { tenantId: climaSur.tenantId, customerSiteId: own.site.id, type: 'SPLIT' } });

      const seen = await db.forTenant(climaSur, async (tx) => ({
        customers: (await tx.customer.findMany({ select: { tenantId: true } })).map((c) => c.tenantId),
        sites: (await tx.customerSite.findMany({ select: { tenantId: true } })).map((s) => s.tenantId),
        equipment: (await tx.equipment.findMany({ select: { tenantId: true } })).map((e) => e.tenantId),
      }));
      expect(seen).toEqual({ customers: [climaSur.tenantId], sites: [climaSur.tenantId], equipment: [climaSur.tenantId] });
    });

    it('sin empresa activa no se ve nada, aunque haya un usuario en contexto', async () => {
      await customerWithSite(climaSur);
      const seen = await db.forUser(climaSur.userId, async (tx) => ({
        customers: await tx.customer.count(),
        sites: await tx.customerSite.count(),
      }));
      expect(seen).toEqual({ customers: 0, sites: 0 });
    });

    it('no puede modificar, borrar ni crear datos de otra empresa', async () => {
      const foreign = await customerWithSite(frioNorte);
      const result = await db.forTenant(climaSur, async (tx) => ({
        updated: await tx.customer.updateMany({ where: { id: foreign.customer.id }, data: { displayName: 'Hackeado' } }),
        deleted: await tx.customerSite.deleteMany({ where: { id: foreign.site.id } }),
      }));
      expect(result).toEqual({ updated: { count: 0 }, deleted: { count: 0 } });

      await expect(
        db.forTenant(climaSur, (tx) =>
          tx.customer.create({ data: { tenantId: frioNorte.tenantId, type: 'PERSON', displayName: 'Intruso' } }),
        ),
      ).rejects.toThrow(/row-level security/i);
      expect(await ctx.admin.customer.findUniqueOrThrow({ where: { id: foreign.customer.id } })).toMatchObject({
        displayName: 'Consorcio Rivadavia 1234',
      });
    });
  });

  describe('restricciones de datos', () => {
    const rejects = (data: Record<string, unknown>) =>
      expect(
        ctx.admin.customer.create({
          data: { tenantId: climaSur.tenantId, type: 'PERSON', displayName: 'Juan Pérez', ...data },
        }),
      ).rejects.toThrow(/check constraint/i);

    it('no acepta nombres ni contactos en blanco', async () => {
      await rejects({ displayName: '   ' });
      await rejects({ contactPhone: '' });
    });

    it('el email de contacto se guarda en minúsculas', async () => {
      await rejects({ contactEmail: 'Juan@Ejemplo.com' });
    });

    it('limita la longitud de las observaciones', async () => {
      await rejects({ notes: 'x'.repeat(2001) });
    });

    it('la capacidad lleva valor y unidad juntos, y es positiva', async () => {
      const { site } = await customerWithSite(climaSur);
      const create = (capacity: Record<string, unknown>) =>
        ctx.admin.equipment.create({
          data: { tenantId: climaSur.tenantId, customerSiteId: site.id, type: 'SPLIT', ...capacity },
        });

      await expect(create({ capacityValue: new Prisma.Decimal(3000) })).rejects.toThrow(/check constraint/i);
      await expect(create({ capacityUnit: 'BTU_H' })).rejects.toThrow(/check constraint/i);
      await expect(create({ capacityValue: new Prisma.Decimal(0), capacityUnit: 'KW' })).rejects.toThrow(
        /check constraint/i,
      );
      await expect(create({ capacityValue: new Prisma.Decimal('3.5'), capacityUnit: 'KW' })).resolves.toBeDefined();
    });

    it('la sede exige calle y localidad con contenido', async () => {
      const { customer } = await customerWithSite(climaSur);
      await expect(
        ctx.admin.customerSite.create({
          data: { tenantId: climaSur.tenantId, customerId: customer.id, streetAddress: ' ', locality: 'CABA' },
        }),
      ).rejects.toThrow(/check constraint/i);
    });
  });
});
