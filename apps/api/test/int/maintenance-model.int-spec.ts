import request from 'supertest';
import type { App } from 'supertest/types.js';
import { ScopedDb } from '../../src/prisma/scoped-db.js';
import {
  createTestApp,
  registration,
  resetDatabase,
  type TestApp,
} from './helpers.js';

/**
 * Modelo del próximo mantenimiento (Hito 4, incremento 1; especificación §5.5
 * y §15.2). Se prueba directo contra la base, con el rol y el pool de la API:
 * las garantías no dependen de que la API valide bien.
 */
describe('Próximo mantenimiento: modelo (integración con PostgreSQL)', () => {
  let ctx: TestApp;
  let db: ScopedDb;

  interface Company {
    tenantId: string;
    userId: string;
    ownerId: string;
    equipmentId: string;
    otherEquipmentId: string;
    otherSiteId: string;
    /** Orden finalizada del primer equipo y otra nueva del mismo equipo. */
    orderId: string;
    newOrderId: string;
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

  /** Empresa con un cliente, dos sedes, dos equipos en la primera y dos órdenes del primero. */
  const company = async (slug: string): Promise<Company> => {
    await request(ctx.app.getHttpServer() as App)
      .post('/api/v1/auth/register')
      .send(registration({ slug }))
      .expect(201);
    const owner = await ctx.admin.tenantMembership.findFirstOrThrow({
      where: { tenant: { slug } },
      select: { id: true, tenantId: true, userId: true },
    });
    const { tenantId } = owner;
    const customer = await ctx.admin.customer.create({
      data: { tenantId, type: 'PERSON', displayName: 'Juan Pérez' },
    });
    const site = (name: string) =>
      ctx.admin.customerSite.create({
        data: {
          tenantId,
          customerId: customer.id,
          name,
          streetAddress: 'Av. Cabildo 2150',
          locality: 'CABA',
        },
      });
    const [first, second] = [await site('Casa'), await site('Oficina')];
    const equipment = () =>
      ctx.admin.equipment.create({
        data: { tenantId, customerSiteId: first.id, type: 'SPLIT' },
      });
    const [split, other] = [await equipment(), await equipment()];
    const order = (number: number) =>
      ctx.admin.workOrder.create({
        data: {
          tenantId,
          number,
          customerSiteId: first.id,
          equipmentId: split.id,
          serviceType: 'PREVENTIVE_MAINTENANCE',
          description: 'Mantenimiento.',
          createdByMembershipId: owner.id,
        },
      });
    return {
      tenantId,
      userId: owner.userId,
      ownerId: owner.id,
      equipmentId: split.id,
      otherEquipmentId: other.id,
      otherSiteId: second.id,
      orderId: (await order(1)).id,
      newOrderId: (await order(2)).id,
    };
  };

  /** Datos mínimos de un plan abierto. */
  const plan = (c: Company, data: Record<string, unknown> = {}) => ({
    tenantId: c.tenantId,
    equipmentId: c.equipmentId,
    dueOn: new Date('2027-06-17'),
    createdByMembershipId: c.ownerId,
    ...data,
  });

  /** Datos de un plan cerrado (confirmado o descartado). */
  const closed = (c: Company) => ({
    closedAt: new Date(),
    closedByMembershipId: c.ownerId,
  });

  const contact = (
    c: Company,
    maintenancePlanId: string,
    data: Record<string, unknown> = {},
  ) => ({
    tenantId: c.tenantId,
    maintenancePlanId,
    channel: 'WHATSAPP' as const,
    outcome: 'NO_ANSWER' as const,
    contactedAt: new Date(),
    contactedByMembershipId: c.ownerId,
    ...data,
  });

  const FK = /foreign key|Foreign key constraint/i;
  const UNIQUE = /unique constraint|Unique constraint/i;

  beforeEach(async () => {
    await resetDatabase(ctx.admin);
    climaSur = await company('climasur');
    frioNorte = await company('frionorte');
  });

  describe('alta', () => {
    it('crea un plan sugerido al cerrar una orden y le registra contactos, con la empresa activa', async () => {
      const created = await db.forTenant(climaSur, async (tx) => {
        const row = await tx.maintenancePlan.create({
          data: plan(climaSur, {
            intervalMonths: 6,
            sourceWorkOrderId: climaSur.orderId,
          }),
        });
        await tx.maintenanceContact.create({ data: contact(climaSur, row.id) });
        return tx.maintenancePlan.update({
          where: { id: row.id },
          data: { status: 'CONTACTED', version: { increment: 1 } },
          include: {
            contacts: true,
            sourceWorkOrder: { select: { number: true } },
          },
        });
      });
      expect(created).toMatchObject({
        status: 'CONTACTED',
        intervalMonths: 6,
        version: 2,
        sourceWorkOrder: { number: 1 },
      });
      expect(created.contacts).toHaveLength(1);
    });

    it('acepta un plan cargado a mano, sin orden de origen ni intervalo', async () => {
      const row = await db.forTenant(climaSur, (tx) =>
        tx.maintenancePlan.create({ data: plan(climaSur) }),
      );
      expect(row).toMatchObject({
        status: 'PENDING',
        intervalMonths: null,
        sourceWorkOrderId: null,
      });
    });
  });

  describe('un plan abierto por equipo (§5.5.6)', () => {
    it('no deja abrir un segundo plan para el mismo equipo', async () => {
      await ctx.admin.maintenancePlan.create({ data: plan(climaSur) });
      await expect(
        ctx.admin.maintenancePlan.create({
          data: plan(climaSur, { status: 'CONTACTED' }),
        }),
      ).rejects.toThrow(UNIQUE);
      // Otro equipo, u otra empresa, sí.
      await ctx.admin.maintenancePlan.create({
        data: plan(climaSur, { equipmentId: climaSur.otherEquipmentId }),
      });
      await ctx.admin.maintenancePlan.create({ data: plan(frioNorte) });
    });

    it('con dos altas simultáneas para el mismo equipo, una sola queda', async () => {
      const results = await Promise.allSettled(
        [1, 2].map(() =>
          db.forTenant(climaSur, (tx) =>
            tx.maintenancePlan.create({ data: plan(climaSur) }),
          ),
        ),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(await ctx.admin.maintenancePlan.count()).toBe(1);
    });

    it('los cerrados no cuentan: un equipo puede tener varios confirmados o descartados y uno abierto', async () => {
      await ctx.admin.maintenancePlan.create({
        data: plan(climaSur, {
          status: 'CONFIRMED',
          confirmedWorkOrderId: climaSur.newOrderId,
          ...closed(climaSur),
        }),
      });
      await ctx.admin.maintenancePlan.create({
        data: plan(climaSur, {
          status: 'DISMISSED',
          dismissReason: 'Ya no tiene el equipo.',
          ...closed(climaSur),
        }),
      });
      await ctx.admin.maintenancePlan.create({ data: plan(climaSur) });
      expect(await ctx.admin.maintenancePlan.count()).toBe(3);
    });

    it('una orden sale de un solo plan', async () => {
      const confirmed = {
        status: 'CONFIRMED',
        confirmedWorkOrderId: climaSur.newOrderId,
        ...closed(climaSur),
      };
      await ctx.admin.maintenancePlan.create({
        data: plan(climaSur, confirmed),
      });
      await expect(
        ctx.admin.maintenancePlan.create({
          data: plan(climaSur, {
            ...confirmed,
            equipmentId: climaSur.otherEquipmentId,
          }),
        }),
      ).rejects.toThrow(UNIQUE);
    });
  });

  describe('restricciones de estado', () => {
    const expectCheck = (data: Record<string, unknown>, constraint: string) =>
      expect(
        ctx.admin.maintenancePlan.create({ data: plan(climaSur, data) }),
      ).rejects.toThrow(new RegExp(constraint));

    it('confirmado exige la orden nueva, que no puede ser la de origen', async () => {
      await expectCheck(
        { status: 'CONFIRMED', ...closed(climaSur) },
        'maintenance_plans_confirmed_chk',
      );
      await expectCheck(
        { confirmedWorkOrderId: climaSur.newOrderId },
        'maintenance_plans_confirmed_chk',
      );
      await expectCheck(
        {
          status: 'CONFIRMED',
          sourceWorkOrderId: climaSur.orderId,
          confirmedWorkOrderId: climaSur.orderId,
          ...closed(climaSur),
        },
        'maintenance_plans_new_order_chk',
      );
    });

    it('descartado exige motivo, y un plan abierto no tiene', async () => {
      await expectCheck(
        { status: 'DISMISSED', ...closed(climaSur) },
        'maintenance_plans_dismissed_chk',
      );
      await expectCheck(
        { dismissReason: 'No le interesa.' },
        'maintenance_plans_dismissed_chk',
      );
      await expectCheck(
        { status: 'DISMISSED', dismissReason: '   ', ...closed(climaSur) },
        'maintenance_plans_text_chk',
      );
    });

    it('cerrado = quién y cuándo; abierto = ninguno', async () => {
      await expectCheck(
        {
          status: 'DISMISSED',
          dismissReason: 'No le interesa.',
          closedAt: new Date(),
        },
        'maintenance_plans_closed_chk',
      );
      await expectCheck(closed(climaSur), 'maintenance_plans_closed_chk');
    });

    it('intervalo de 1 a 60 meses y sin textos en blanco', async () => {
      await expectCheck(
        { intervalMonths: 0 },
        'maintenance_plans_interval_chk',
      );
      await expectCheck(
        { intervalMonths: 61 },
        'maintenance_plans_interval_chk',
      );
      await expectCheck({ note: '' }, 'maintenance_plans_text_chk');
      const row = await ctx.admin.maintenancePlan.create({
        data: plan(climaSur),
      });
      await expect(
        ctx.admin.maintenanceContact.create({
          data: contact(climaSur, row.id, { note: ' ' }),
        }),
      ).rejects.toThrow(/maintenance_contacts_note_chk/);
    });
  });

  describe('integridad entre empresas (FK compuestas)', () => {
    // Con el rol dueño (sin RLS): las que lo impiden son las FK, no la política.
    it('un plan no puede apuntar a un equipo, orden o persona de otra empresa (§15.2.2)', async () => {
      for (const data of [
        { equipmentId: frioNorte.equipmentId },
        { sourceWorkOrderId: frioNorte.orderId },
        { createdByMembershipId: frioNorte.ownerId },
        {
          status: 'CONFIRMED',
          confirmedWorkOrderId: frioNorte.newOrderId,
          ...closed(climaSur),
        },
        {
          status: 'DISMISSED',
          dismissReason: 'No le interesa.',
          closedAt: new Date(),
          closedByMembershipId: frioNorte.ownerId,
        },
      ]) {
        await expect(
          ctx.admin.maintenancePlan.create({ data: plan(climaSur, data) }),
        ).rejects.toThrow(FK);
      }
    });

    it('un contacto solo de un plan y una persona de la misma empresa', async () => {
      const row = await ctx.admin.maintenancePlan.create({
        data: plan(climaSur),
      });
      await expect(
        ctx.admin.maintenanceContact.create({
          data: contact(climaSur, row.id, {
            contactedByMembershipId: frioNorte.ownerId,
          }),
        }),
      ).rejects.toThrow(FK);
      await expect(
        ctx.admin.maintenanceContact.create({
          data: { ...contact(climaSur, row.id), tenantId: frioNorte.tenantId },
        }),
      ).rejects.toThrow(FK);
    });

    it('si el equipo se mueve de sede, su plan lo acompaña; y no se borra un equipo con planes', async () => {
      const row = await ctx.admin.maintenancePlan.create({
        data: plan(climaSur, { equipmentId: climaSur.otherEquipmentId }),
      });
      await db.forTenant(climaSur, (tx) =>
        tx.equipment.update({
          where: { id: climaSur.otherEquipmentId },
          data: { customerSiteId: climaSur.otherSiteId },
        }),
      );
      const moved = await ctx.admin.maintenancePlan.findUniqueOrThrow({
        where: { id: row.id },
        select: { equipment: { select: { customerSiteId: true } } },
      });
      expect(moved.equipment.customerSiteId).toBe(climaSur.otherSiteId);
      await expect(
        ctx.admin.equipment.delete({
          where: { id: climaSur.otherEquipmentId },
        }),
      ).rejects.toThrow(FK);
    });
  });

  describe('historial y aislamiento (RLS)', () => {
    it('la API agrega contactos pero no los edita ni borra, y no borra planes', async () => {
      const row = await ctx.admin.maintenancePlan.create({
        data: plan(climaSur),
      });
      const created = await db.forTenant(climaSur, (tx) =>
        tx.maintenanceContact.create({ data: contact(climaSur, row.id) }),
      );
      await expect(
        db.forTenant(climaSur, (tx) =>
          tx.maintenanceContact.update({
            where: { id: created.id },
            data: { outcome: 'CALL_BACK' },
          }),
        ),
      ).rejects.toThrow(/permission denied/i);
      await expect(
        db.forTenant(climaSur, (tx) =>
          tx.maintenanceContact.delete({ where: { id: created.id } }),
        ),
      ).rejects.toThrow(/permission denied/i);
      await expect(
        db.forTenant(climaSur, (tx) =>
          tx.maintenancePlan.delete({ where: { id: row.id } }),
        ),
      ).rejects.toThrow(/permission denied/i);
    });

    it('cada empresa ve solo sus planes y contactos, y no toca los ajenos', async () => {
      const foreign = await ctx.admin.maintenancePlan.create({
        data: plan(frioNorte),
      });
      await ctx.admin.maintenanceContact.create({
        data: contact(frioNorte, foreign.id),
      });
      await ctx.admin.maintenancePlan.create({ data: plan(climaSur) });

      const seen = await db.forTenant(climaSur, async (tx) => ({
        plans: (
          await tx.maintenancePlan.findMany({ select: { tenantId: true } })
        ).map((p) => p.tenantId),
        contacts: await tx.maintenanceContact.count(),
        updated: await tx.maintenancePlan.updateMany({
          where: { id: foreign.id },
          data: { dueOn: new Date('2027-01-01') },
        }),
      }));
      expect(seen).toEqual({
        plans: [climaSur.tenantId],
        contacts: 0,
        updated: { count: 0 },
      });

      await expect(
        db.forTenant(climaSur, (tx) =>
          tx.maintenancePlan.create({
            data: plan(frioNorte, { equipmentId: frioNorte.otherEquipmentId }),
          }),
        ),
      ).rejects.toThrow(/row-level security/i);
      await expect(
        db.forTenant(climaSur, (tx) =>
          tx.maintenanceContact.create({
            data: contact(frioNorte, foreign.id),
          }),
        ),
      ).rejects.toThrow(/row-level security/i);
    });
  });
});
