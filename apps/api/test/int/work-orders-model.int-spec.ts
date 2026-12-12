import request from 'supertest';
import type { App } from 'supertest/types.js';
import { checklistFor } from '../../src/modules/work-orders/domain/checklist-templates.js';
import { nextWorkOrderNumber } from '../../src/modules/work-orders/domain/work-order-number.js';
import { ScopedDb } from '../../src/prisma/scoped-db.js';
import {
  addMember,
  createTestApp,
  registration,
  resetDatabase,
  type TestApp,
} from './helpers.js';

/**
 * Modelo de órdenes (Hito 3, incremento 1; especificación §5.3, §5.4, §11 y
 * §15.2). Se prueba directo contra la base, con el rol y el pool de la API:
 * las garantías no dependen de que la API valide bien.
 */
describe('Órdenes: modelo (integración con PostgreSQL)', () => {
  let ctx: TestApp;
  let db: ScopedDb;

  interface Company {
    tenantId: string;
    userId: string;
    /** Membresía del propietario (creador de las órdenes). */
    ownerId: string;
    siteId: string;
    otherSiteId: string;
    equipmentId: string;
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

  /** Empresa con un cliente, dos sedes y un equipo en la primera. */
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
    const equipment = await ctx.admin.equipment.create({
      data: { tenantId, customerSiteId: first.id, type: 'SPLIT' },
    });
    return {
      tenantId,
      userId: owner.userId,
      ownerId: owner.id,
      siteId: first.id,
      otherSiteId: second.id,
      equipmentId: equipment.id,
    };
  };

  let nextNumber = 1;
  /** Datos mínimos de una orden en borrador. */
  const draft = (c: Company, data: Record<string, unknown> = {}) => ({
    tenantId: c.tenantId,
    number: nextNumber++,
    customerSiteId: c.siteId,
    equipmentId: c.equipmentId,
    serviceType: 'REPAIR' as const,
    description: 'No enfría.',
    createdByMembershipId: c.ownerId,
    ...data,
  });

  const FK = /foreign key|Foreign key constraint/i;
  const CHECK = /check constraint|violates check/i;

  beforeEach(async () => {
    await resetDatabase(ctx.admin);
    climaSur = await company('climasur');
    frioNorte = await company('frionorte');
  });

  describe('alta', () => {
    it('crea una orden con su checklist, como lo hará la API (con la empresa activa)', async () => {
      const order = await db.forTenant(climaSur, async (tx) => {
        const number = await nextWorkOrderNumber(tx, climaSur.tenantId);
        const created = await tx.workOrder.create({
          data: draft(climaSur, { number }),
        });
        await tx.workOrderChecklistItem.createMany({
          data: checklistFor('REPAIR').map((item) => ({
            tenantId: climaSur.tenantId,
            workOrderId: created.id,
            ...item,
          })),
        });
        await tx.workOrderEvent.create({
          data: {
            tenantId: climaSur.tenantId,
            workOrderId: created.id,
            kind: 'CREATED',
            toStatus: 'DRAFT',
            actorMembershipId: climaSur.ownerId,
          },
        });
        return tx.workOrder.findUniqueOrThrow({
          where: { id: created.id },
          include: { checklist: true, events: true },
        });
      });
      expect(order).toMatchObject({
        number: 1,
        status: 'DRAFT',
        priority: 'NORMAL',
        version: 1,
      });
      expect(order.checklist).toHaveLength(checklistFor('REPAIR').length);
      expect(order.events).toHaveLength(1);
    });

    it('acepta una orden sin equipo (por identificar)', async () => {
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, { equipmentId: null }),
        }),
      ).resolves.toMatchObject({
        equipmentId: null,
      });
    });
  });

  describe('número correlativo por empresa', () => {
    it('no repite números con altas simultáneas, y cada empresa cuenta por separado', async () => {
      const take = (c: Company) =>
        db.forTenant(c, (tx) => nextWorkOrderNumber(tx, c.tenantId));
      const numbers = await Promise.all(
        Array.from({ length: 8 }, () => take(climaSur)),
      );
      expect([...numbers].sort((a, b) => a - b)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8,
      ]);
      expect(await take(frioNorte)).toBe(1);
    });

    it('un alta que falla no consume número', async () => {
      await expect(
        db.forTenant(climaSur, async (tx) => {
          await nextWorkOrderNumber(tx, climaSur.tenantId);
          throw new Error('falla el alta');
        }),
      ).rejects.toThrow('falla el alta');
      expect(
        await db.forTenant(climaSur, (tx) =>
          nextWorkOrderNumber(tx, climaSur.tenantId),
        ),
      ).toBe(1);
    });

    it('no se puede usar ni tocar el contador de otra empresa', async () => {
      await db.forTenant(frioNorte, (tx) =>
        nextWorkOrderNumber(tx, frioNorte.tenantId),
      );
      await expect(
        db.forTenant(climaSur, (tx) =>
          nextWorkOrderNumber(tx, frioNorte.tenantId),
        ),
      ).rejects.toThrow(/row-level security/i);
    });

    it('el número es único dentro de la empresa', async () => {
      await ctx.admin.workOrder.create({
        data: draft(climaSur, { number: 50 }),
      });
      await expect(
        ctx.admin.workOrder.create({ data: draft(climaSur, { number: 50 }) }),
      ).rejects.toThrow(/unique constraint/i);
      await expect(
        ctx.admin.workOrder.create({ data: draft(frioNorte, { number: 50 }) }),
      ).resolves.toBeDefined();
    });
  });

  describe('integridad entre empresas y sedes (FK compuestas)', () => {
    // Con el rol dueño (sin RLS): las que lo impiden son las FK, no la política.
    it('el equipo tiene que ser de la sede de la orden', async () => {
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, { customerSiteId: climaSur.otherSiteId }),
        }),
      ).rejects.toThrow(FK);
    });

    it('una orden no puede apuntar a una sede, equipo o técnico de otra empresa (§15.2.2)', async () => {
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, {
            customerSiteId: frioNorte.siteId,
            equipmentId: null,
          }),
        }),
      ).rejects.toThrow(FK);
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, {
            customerSiteId: frioNorte.siteId,
            equipmentId: frioNorte.equipmentId,
          }),
        }),
      ).rejects.toThrow(FK);
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, { assignedMembershipId: frioNorte.ownerId }),
        }),
      ).rejects.toThrow(FK);
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, { createdByMembershipId: frioNorte.ownerId }),
        }),
      ).rejects.toThrow(FK);
    });

    it('checklist y eventos solo de órdenes y personas de la misma empresa', async () => {
      const order = await ctx.admin.workOrder.create({ data: draft(climaSur) });
      await expect(
        ctx.admin.workOrderEvent.create({
          data: {
            tenantId: climaSur.tenantId,
            workOrderId: order.id,
            kind: 'CREATED',
            toStatus: 'DRAFT',
            actorMembershipId: frioNorte.ownerId,
          },
        }),
      ).rejects.toThrow(FK);
      await expect(
        ctx.admin.workOrderChecklistItem.create({
          data: {
            tenantId: frioNorte.tenantId,
            workOrderId: order.id,
            position: 1,
            label: 'Paso',
          },
        }),
      ).rejects.toThrow(FK);
    });

    it('si el equipo se mueve de sede, sus órdenes lo acompañan', async () => {
      const order = await ctx.admin.workOrder.create({ data: draft(climaSur) });
      await db.forTenant(climaSur, (tx) =>
        tx.equipment.update({
          where: { id: climaSur.equipmentId },
          data: { customerSiteId: climaSur.otherSiteId },
        }),
      );
      expect(
        await ctx.admin.workOrder.findUniqueOrThrow({
          where: { id: order.id },
        }),
      ).toMatchObject({
        customerSiteId: climaSur.otherSiteId,
        equipmentId: climaSur.equipmentId,
      });
    });

    it('no se borra un equipo ni una sede con órdenes', async () => {
      await ctx.admin.workOrder.create({ data: draft(climaSur) });
      await expect(
        ctx.admin.equipment.delete({ where: { id: climaSur.equipmentId } }),
      ).rejects.toThrow(FK);
      await expect(
        ctx.admin.customerSite.delete({ where: { id: climaSur.siteId } }),
      ).rejects.toThrow(FK);
    });
  });

  describe('restricciones de estado', () => {
    const scheduled = {
      scheduledDate: new Date('2026-12-08'),
      assignedMembershipId: undefined as string | undefined,
    };

    it('fuera de borrador exige fecha y técnico', async () => {
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, { status: 'SCHEDULED' }),
        }),
      ).rejects.toThrow(CHECK);
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, {
            status: 'SCHEDULED',
            ...scheduled,
            assignedMembershipId: climaSur.ownerId,
          }),
        }),
      ).resolves.toBeDefined();
      // Cancelar un borrador no exige agenda.
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, { status: 'CANCELLED' }),
        }),
      ).resolves.toBeDefined();
    });

    it('empezada exige inicio; finalizada exige fin y resultado', async () => {
      const base = { ...scheduled, assignedMembershipId: climaSur.ownerId };
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, { ...base, status: 'IN_PROGRESS' }),
        }),
      ).rejects.toThrow(CHECK);
      const started = { ...base, startedAt: new Date() };
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, {
            ...started,
            status: 'COMPLETED',
            completedAt: new Date(),
          }),
        }),
      ).rejects.toThrow(CHECK);
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, {
            ...started,
            status: 'COMPLETED',
            resultSummary: 'Listo.',
          }),
        }),
      ).rejects.toThrow(CHECK);
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, {
            ...started,
            status: 'COMPLETED',
            completedAt: new Date(),
            resultSummary: 'Listo.',
          }),
        }),
      ).resolves.toBeDefined();
    });

    it('la ventana horaria va con fecha y termina después de empezar', async () => {
      const time = (hhmm: string) => new Date(`1970-01-01T${hhmm}:00Z`);
      const cases = [
        { windowStart: time('09:00') },
        {
          scheduledDate: new Date('2026-12-08'),
          windowStart: time('11:00'),
          windowEnd: time('09:00'),
        },
        { scheduledDate: new Date('2026-12-08'), windowEnd: time('11:00') },
      ];
      for (const data of cases) {
        await expect(
          ctx.admin.workOrder.create({ data: draft(climaSur, data) }),
        ).rejects.toThrow(CHECK);
      }
    });

    it('rechaza textos en blanco y un ítem marcado sin autor', async () => {
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, { description: '   ' }),
        }),
      ).rejects.toThrow(CHECK);
      const order = await ctx.admin.workOrder.create({ data: draft(climaSur) });
      await expect(
        ctx.admin.workOrderChecklistItem.create({
          data: {
            tenantId: climaSur.tenantId,
            workOrderId: order.id,
            position: 1,
            label: 'Paso',
            done: true,
          },
        }),
      ).rejects.toThrow(CHECK);
    });
  });

  describe('historial y aislamiento (RLS)', () => {
    it('la API puede agregar eventos pero no editarlos ni borrarlos', async () => {
      const order = await ctx.admin.workOrder.create({ data: draft(climaSur) });
      const event = await db.forTenant(climaSur, (tx) =>
        tx.workOrderEvent.create({
          data: {
            tenantId: climaSur.tenantId,
            workOrderId: order.id,
            kind: 'CREATED',
            toStatus: 'DRAFT',
            actorMembershipId: climaSur.ownerId,
          },
        }),
      );
      await expect(
        db.forTenant(climaSur, (tx) =>
          tx.workOrderEvent.update({
            where: { id: event.id },
            data: { reason: 'otro' },
          }),
        ),
      ).rejects.toThrow(/permission denied/i);
      await expect(
        db.forTenant(climaSur, (tx) =>
          tx.workOrderEvent.delete({ where: { id: event.id } }),
        ),
      ).rejects.toThrow(/permission denied/i);
    });

    it('el antes y después de un evento solo acompaña cambios de técnico, agenda o equipo', async () => {
      const order = await ctx.admin.workOrder.create({ data: draft(climaSur) });
      const base = {
        tenantId: climaSur.tenantId,
        workOrderId: order.id,
        actorMembershipId: climaSur.ownerId,
      };
      await ctx.admin.workOrderEvent.create({
        data: {
          ...base,
          kind: 'SCHEDULE_CHANGED',
          changes: { from: null, to: { scheduledDate: '2026-12-17' } },
        },
      });
      await expect(
        ctx.admin.workOrderEvent.create({
          data: {
            ...base,
            kind: 'CREATED',
            toStatus: 'DRAFT',
            changes: { from: null, to: null },
          },
        }),
      ).rejects.toThrow(/work_order_events_changes_chk/);
      await expect(
        ctx.admin.workOrderEvent.create({
          data: { ...base, kind: 'SCHEDULE_CHANGED', changes: { to: null } },
        }),
      ).rejects.toThrow(/work_order_events_changes_chk/);
    });

    it('cada empresa ve solo sus órdenes, checklist y eventos, y no toca los ajenos', async () => {
      const foreign = await ctx.admin.workOrder.create({
        data: draft(frioNorte),
      });
      await ctx.admin.workOrderChecklistItem.create({
        data: {
          tenantId: frioNorte.tenantId,
          workOrderId: foreign.id,
          position: 1,
          label: 'Paso',
        },
      });
      await ctx.admin.workOrder.create({ data: draft(climaSur) });

      const seen = await db.forTenant(climaSur, async (tx) => ({
        orders: (
          await tx.workOrder.findMany({ select: { tenantId: true } })
        ).map((o) => o.tenantId),
        checklist: await tx.workOrderChecklistItem.count(),
        updated: await tx.workOrder.updateMany({
          where: { id: foreign.id },
          data: { description: 'Hackeado' },
        }),
      }));
      expect(seen).toEqual({
        orders: [climaSur.tenantId],
        checklist: 0,
        updated: { count: 0 },
      });

      await expect(
        db.forTenant(climaSur, (tx) =>
          tx.workOrder.create({ data: draft(frioNorte) }),
        ),
      ).rejects.toThrow(/row-level security/i);
    });

    it('un técnico de la empresa puede quedar asignado', async () => {
      const technician = await addMember(ctx, {
        tenantSlug: 'climasur',
        role: 'TECHNICIAN',
      });
      const membership = await ctx.admin.tenantMembership.findFirstOrThrow({
        where: {
          tenantId: climaSur.tenantId,
          user: { email: technician.email },
        },
      });
      await expect(
        ctx.admin.workOrder.create({
          data: draft(climaSur, {
            status: 'SCHEDULED',
            scheduledDate: new Date('2026-12-08'),
            assignedMembershipId: membership.id,
          }),
        }),
      ).resolves.toMatchObject({ assignedMembershipId: membership.id });
    });
  });
});
