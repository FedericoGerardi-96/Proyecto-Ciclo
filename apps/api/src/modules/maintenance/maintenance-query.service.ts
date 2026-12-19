import { Injectable } from '@nestjs/common';
import { dateToDb } from '../../common/local-date.js';
import { searchTerms } from '../../common/search.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { ScopedDb, type Tx } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import { FINAL_STATUSES } from '../work-orders/domain/work-order-status.js';
import { EQUIPMENT_SELECT } from '../work-orders/work-order-select.js';
import { tenantToday } from '../work-orders/work-orders-query.service.js';
import {
  isOpenPlan,
  UPCOMING_WINDOW_DAYS,
  upcomingUntil,
} from './domain/maintenance-plan.js';
import type {
  EquipmentMaintenanceResponse,
  MaintenanceCountsResponse,
  MaintenanceGroupResponse,
  MaintenanceListQueryDto,
  MaintenanceListResponse,
  MaintenanceNextResponse,
  MaintenanceView,
  SiteMaintenanceResponse,
} from './dto/maintenance.dto.js';
import { equipmentNotFound, siteNotFound } from './maintenance-errors.js';
import {
  bySite,
  CONTACT_SELECT,
  loadPlans,
  loadSites,
  OPEN_PLAN_WHERE,
  toContact,
  toGroup,
} from './maintenance-select.js';

/** Anteriores que muestra la ficha del equipo. */
const PREVIOUS_LIMIT = 20;

/**
 * Consultas del próximo mantenimiento para la oficina (Hito 4, incremento 2).
 * Todo filtra por `ctx.tenantId` y corre con el contexto RLS de la empresa.
 */
@Injectable()
export class MaintenanceQueryService {
  constructor(private readonly db: ScopedDb) {}

  /** Una pestaña del listado, agrupada por cliente y sede. */
  list(
    ctx: TenantContext,
    query: MaintenanceListQueryDto,
  ): Promise<MaintenanceListResponse> {
    return this.db.forTenant(ctx, async (tx) => {
      const today = await tenantToday(tx, ctx.tenantId);
      const where: Prisma.MaintenancePlanWhereInput = {
        ...viewWhere(query.view, today, query.timing),
        AND: searchTerms(query.search).map(termWhere),
      };
      const groups = await findGroups(tx, ctx.tenantId, today, where, {
        view: query.view,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      });
      return {
        today,
        counts: await maintenanceCounts(tx, ctx.tenantId, today),
        items: groups.items,
        page: query.page,
        pageSize: query.pageSize,
        total: groups.total,
        plansTotal: groups.plansTotal,
        nextLater:
          query.view === 'TO_CONTACT'
            ? await nextOpenPlan(tx, ctx.tenantId, {
                dueOn: { gt: dateToDb(upcomingUntil(today)) },
              })
            : null,
      };
    });
  }

  /**
   * Los abiertos de una sede, para contactar al cliente: los que vencen en
   * 30 días o menos (todos, si ninguno); el resto, para ofrecer.
   */
  site(ctx: TenantContext, siteId: string): Promise<SiteMaintenanceResponse> {
    const { tenantId } = ctx;
    return this.db.forTenant(ctx, async (tx) => {
      const sites = await loadSites(tx, tenantId, [siteId]);
      const site = sites.get(siteId);
      if (!site) throw siteNotFound();
      const today = await tenantToday(tx, tenantId);
      const open = (
        await loadPlans(
          tx,
          { tenantId, today },
          { ...OPEN_PLAN_WHERE, equipment: { customerSiteId: siteId } },
        )
      ).map(({ plan }) => plan);
      const near = open.filter(
        (plan) => (plan.daysUntil ?? 0) <= UPCOMING_WINDOW_DAYS,
      );
      const plans = near.length > 0 ? near : open;
      return {
        today,
        group: toGroup(
          site,
          plans,
          open.filter((plan) => !plans.includes(plan)),
          new Date(),
        ),
      };
    });
  }

  /** El mantenimiento vigente del equipo, con sus contactos, y los anteriores. */
  equipment(
    ctx: TenantContext,
    equipmentId: string,
  ): Promise<EquipmentMaintenanceResponse> {
    const { tenantId } = ctx;
    return this.db.forTenant(ctx, async (tx) => {
      const equipment = await tx.equipment.findUnique({
        where: { tenantId_id: { tenantId, id: equipmentId } },
        select: { id: true },
      });
      if (!equipment) throw equipmentNotFound();
      const today = await tenantToday(tx, tenantId);
      const plans = (
        await loadPlans(tx, { tenantId, today }, { equipmentId }, [
          { closedAt: { sort: 'desc', nulls: 'first' } },
          { createdAt: 'desc' },
          { id: 'desc' },
        ])
      ).map(({ plan }) => plan);

      // El abierto; si no hay, el confirmado cuya visita todavía no se cerró.
      const current =
        plans.find((plan) => isOpenPlan(plan.status)) ??
        plans.find(
          (plan) =>
            plan.confirmedWorkOrder &&
            !FINAL_STATUSES.includes(plan.confirmedWorkOrder.status),
        ) ??
        null;
      const contacts = current
        ? await tx.maintenanceContact.findMany({
            where: { tenantId, maintenancePlanId: current.id },
            orderBy: [{ contactedAt: 'desc' }, { id: 'desc' }],
            select: CONTACT_SELECT,
          })
        : [];
      return {
        today,
        current: current
          ? Object.assign({ contacts: contacts.map(toContact) }, current)
          : null,
        previous: plans
          .filter((plan) => plan !== current)
          .slice(0, PREVIOUS_LIMIT),
      };
    });
  }
}

// ---------------------------------------------------------------------------
// Piezas compartidas con el inicio
// ---------------------------------------------------------------------------

export function viewWhere(
  view: MaintenanceView,
  today: string,
  timing?: 'OVERDUE' | 'UPCOMING',
): Prisma.MaintenancePlanWhereInput {
  const until = dateToDb(upcomingUntil(today));
  switch (view) {
    case 'TO_CONTACT':
      return {
        ...OPEN_PLAN_WHERE,
        dueOn:
          timing === 'OVERDUE'
            ? { lt: dateToDb(today) }
            : timing === 'UPCOMING'
              ? { gte: dateToDb(today), lte: until }
              : { lte: until },
      };
    case 'LATER':
      return { ...OPEN_PLAN_WHERE, dueOn: { gt: until } };
    case 'CONFIRMED':
      return { status: 'CONFIRMED' };
    case 'DISMISSED':
      return { status: 'DISMISSED' };
  }
}

/** Cada palabra: cliente (nombre, contacto, teléfono), dirección o equipo. */
function termWhere(term: string): Prisma.MaintenancePlanWhereInput {
  return {
    equipment: {
      OR: [
        { searchText: { contains: term } },
        { site: { searchText: { contains: term } } },
        { site: { customer: { searchText: { contains: term } } } },
      ],
    },
  };
}

export async function maintenanceCounts(
  tx: Tx,
  tenantId: string,
  today: string,
): Promise<MaintenanceCountsResponse> {
  const count = (where: Prisma.MaintenancePlanWhereInput) =>
    tx.maintenancePlan.count({ where: { ...where, tenantId } });
  // De a una: comparten la conexión de la transacción.
  const toContact = await count(viewWhere('TO_CONTACT', today));
  const toContactOverdue = await count(
    viewWhere('TO_CONTACT', today, 'OVERDUE'),
  );
  const later = await count(viewWhere('LATER', today));
  const confirmed = await count(viewWhere('CONFIRMED', today));
  const dismissed = await count(viewWhere('DISMISSED', today));
  return { toContact, toContactOverdue, later, confirmed, dismissed };
}

/** El abierto que vence primero entre los que cumplen `where`. */
export async function nextOpenPlan(
  tx: Tx,
  tenantId: string,
  where: Prisma.MaintenancePlanWhereInput = {},
): Promise<MaintenanceNextResponse | null> {
  const row = await tx.maintenancePlan.findFirst({
    where: { ...where, ...OPEN_PLAN_WHERE, tenantId },
    orderBy: [{ dueOn: 'asc' }, { id: 'asc' }],
    select: {
      dueOn: true,
      equipment: {
        select: {
          ...EQUIPMENT_SELECT,
          site: { select: { customer: { select: { displayName: true } } } },
        },
      },
    },
  });
  if (!row) return null;
  const { site, ...equipment } = row.equipment;
  return {
    dueOn: row.dueOn.toISOString().slice(0, 10),
    equipment,
    customerName: site.customer.displayName,
  };
}

/**
 * Grupos por sede de los planes que cumplen `where`, paginados por grupo. Las
 * pestañas abiertas van por la fecha más cercana del grupo y suman, para
 * ofrecer, los otros planes abiertos de la sede; las cerradas, por el cierre
 * más reciente.
 */
export async function findGroups(
  tx: Tx,
  tenantId: string,
  today: string,
  where: Prisma.MaintenancePlanWhereInput,
  options: {
    view: MaintenanceView;
    skip: number;
    take: number;
    offer?: boolean;
  },
): Promise<{
  items: MaintenanceGroupResponse[];
  total: number;
  plansTotal: number;
}> {
  const openView = options.view === 'TO_CONTACT' || options.view === 'LATER';
  const orderBy: Prisma.MaintenancePlanOrderByWithRelationInput[] = openView
    ? [{ dueOn: 'asc' }, { id: 'asc' }]
    : [{ closedAt: 'desc' }, { id: 'desc' }];

  // Primero solo las claves, para paginar por grupo sin traer todo.
  const keys = await tx.maintenancePlan.findMany({
    where: { ...where, tenantId },
    orderBy,
    select: { id: true, equipment: { select: { customerSiteId: true } } },
  });
  const idsBySite = new Map<string, string[]>();
  for (const key of keys) {
    const siteId = key.equipment.customerSiteId;
    idsBySite.set(siteId, [...(idsBySite.get(siteId) ?? []), key.id]);
  }
  const pageSites = [...idsBySite.keys()].slice(
    options.skip,
    options.skip + options.take,
  );
  const pageIds = pageSites.flatMap((siteId) => idsBySite.get(siteId)!);
  const scope = { tenantId, today };

  const plans = bySite(
    await loadPlans(tx, scope, { id: { in: pageIds } }, orderBy),
  );
  const offers =
    openView && options.offer !== false && pageSites.length > 0
      ? bySite(
          await loadPlans(tx, scope, {
            ...OPEN_PLAN_WHERE,
            id: { notIn: pageIds },
            equipment: { customerSiteId: { in: pageSites } },
          }),
        )
      : new Map();
  const sites = await loadSites(tx, tenantId, pageSites);
  const now = new Date();

  return {
    items: pageSites.map((siteId) =>
      toGroup(
        sites.get(siteId)!,
        plans.get(siteId) ?? [],
        offers.get(siteId) ?? [],
        now,
      ),
    ),
    total: idsBySite.size,
    plansTotal: keys.length,
  };
}
