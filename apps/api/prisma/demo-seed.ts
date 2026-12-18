import type { PrismaClient } from '../src/generated/prisma/client.js';
import type {
  CapacityUnit,
  CustomerType,
  EquipmentType,
  MaintenanceContactChannel,
  MaintenanceContactOutcome,
  MaintenancePlanStatus,
  MembershipRole,
  ServiceType,
  WorkOrderPriority,
  WorkOrderStatus,
} from '../src/generated/prisma/enums.js';
import { invitationExpiry, newInvitationToken } from '../src/modules/invitations/invitation-token.js';
import { addMonths } from '../src/modules/maintenance/domain/maintenance-plan.js';
import { checklistFor } from '../src/modules/work-orders/domain/checklist-templates.js';

/**
 * Datos de demostración (especificación §16). Hito 1: dos empresas
 * independientes, con marca distinta, y personas en cada rol. Hito 2: sus
 * clientes, sedes y equipos de climatización. Hito 3: órdenes en todos los
 * estados, fechadas a partir del día en que se corre el seed. Hito 4: próximos
 * mantenimientos en todos los estados (vencidos, próximos, más adelante,
 * contactados, confirmados y descartados), también relativos a ese día.
 *
 * SIMULACIÓN: empresas, personas, clientes, direcciones, teléfonos y números
 * de serie son ficticios. Los emails usan el
 * dominio reservado `.example`, que nunca recibe correo real.
 */
export const DEMO_PASSWORD = 'ciclo-demo-2026';

interface DemoMember {
  email: string;
  role: MembershipRole;
  /** Invitación pendiente (ADR-006): no es miembro todavía y no tiene cuenta. */
  invited?: boolean;
}

interface DemoEquipment {
  type: EquipmentType;
  brand?: string;
  model?: string;
  serialNumber?: string;
  capacity?: { value: string; unit: CapacityUnit };
  location?: string;
  notes?: string;
}

interface DemoSite {
  name?: string;
  streetAddress: string;
  addressDetails?: string;
  locality: string;
  province?: string;
  postalCode?: string;
  accessNotes?: string;
  equipment: DemoEquipment[];
}

interface DemoCustomer {
  type: CustomerType;
  displayName: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  notes?: string;
  sites: DemoSite[];
}

/**
 * Orden demo. Las fechas son relativas al día en que se corre el seed (en la
 * zona horaria de la empresa), así siempre hay visitas «de hoy».
 */
interface DemoWorkOrder {
  customer: string;
  /** Nombre de la sede (si falta, la primera). */
  site?: string;
  /** Número de serie o ubicación del equipo; sin equipo = por identificar. */
  equipment?: string;
  serviceType: ServiceType;
  priority?: WorkOrderPriority;
  description: string;
  /** Días desde hoy: 0 = hoy, -7 = hace una semana. */
  day?: number;
  window?: [start: string, end?: string];
  assignee?: string;
  createdBy: string;
  /** Estados que recorrió, desde el alta (DRAFT o SCHEDULED). */
  path: WorkOrderStatus[];
  /** Motivo de cada estado que lo pide (pausa, aprobación, cancelación). */
  reasons?: Partial<Record<WorkOrderStatus, string>>;
  /** Cuántos pasos del checklist hizo el técnico (en orden), o todos. */
  checklistDone?: number | 'all';
  resultSummary?: string;
  materials?: string;
}

/** Contacto con el cliente por un plan demo. */
interface DemoMaintenanceContact {
  /** Días desde hoy (negativo = pasado) y hora local. */
  day: number;
  time: string;
  channel: MaintenanceContactChannel;
  outcome: MaintenanceContactOutcome;
  by: string;
  note?: string;
}

/**
 * Próximo mantenimiento demo (plan del Hito 4). La fecha sugerida es relativa a
 * hoy (`dueDay`) o, si salió del cierre de una orden, `intervalMonths` después
 * de la visita de esa orden.
 */
interface DemoMaintenancePlan {
  customer: string;
  site?: string;
  /** Número de serie o ubicación del equipo. */
  equipment: string;
  dueDay?: number;
  intervalMonths?: number;
  status: MaintenancePlanStatus;
  createdBy: string;
  /** Días desde hoy en que se cargó (si salió de una orden, al finalizarla). */
  createdDay?: number;
  note?: string;
  /** Número de la orden en cuyo cierre se sugirió. */
  sourceOrder?: number;
  /** Número de la orden creada al confirmar. */
  confirmedOrder?: number;
  dismissReason?: string;
  /** Quién lo confirmó (por teléfono, al crear la orden). */
  confirmedBy?: string;
  contacts?: DemoMaintenanceContact[];
}

interface DemoCompany {
  name: string;
  slug: string;
  timezone: string;
  primaryColor: string;
  contactEmail: string;
  contactPhone: string;
  members: DemoMember[];
  customers: DemoCustomer[];
  workOrders: DemoWorkOrder[];
  maintenancePlans: DemoMaintenancePlan[];
}

interface DemoPerson {
  email: string;
  displayName: string;
  /** Solo invitada: no se le crea cuenta. */
  invited?: boolean;
}

/** Enlace de una invitación demo (el token solo existe en este momento). */
export interface DemoInvitation {
  slug: string;
  email: string;
  token: string;
}

export const DEMO_PEOPLE: DemoPerson[] = [
  { email: 'ana@climasur.example', displayName: 'Ana Pereyra' },
  { email: 'carlos@climasur.example', displayName: 'Carlos Gómez' },
  { email: 'diego@climasur.example', displayName: 'Diego Ruiz' },
  { email: 'bruno@frionorte.example', displayName: 'Bruno Sosa' },
  { email: 'martin@frionorte.example', displayName: 'Martín Díaz', invited: true },
  // Trabaja para las dos empresas: sirve para probar el selector de empresa.
  { email: 'lucia@tecnica.example', displayName: 'Lucía Benítez' },
];

export const DEMO_COMPANIES: DemoCompany[] = [
  {
    name: 'ClimaSur Servicios',
    slug: 'climasur',
    timezone: 'America/Argentina/Buenos_Aires',
    primaryColor: '#0E7490',
    contactEmail: 'contacto@climasur.example',
    contactPhone: '+54 11 4555-0101',
    members: [
      { email: 'ana@climasur.example', role: 'OWNER' },
      { email: 'carlos@climasur.example', role: 'COORDINATOR' },
      { email: 'diego@climasur.example', role: 'TECHNICIAN' },
      { email: 'lucia@tecnica.example', role: 'TECHNICIAN' },
    ],
    customers: [
      {
        type: 'PERSON',
        displayName: 'Juan Pérez',
        contactPhone: '+54 11 5555-0111',
        contactEmail: 'juan.perez@correo.example',
        sites: [
          {
            name: 'Casa',
            streetAddress: 'Av. Cabildo 2150',
            addressDetails: '4° B',
            locality: 'CABA',
            postalCode: 'C1428',
            accessNotes: 'Portero eléctrico 4B. Por la mañana.',
            equipment: [
              {
                type: 'SPLIT',
                brand: 'BGH',
                model: 'Silent Air',
                serialNumber: 'DEMO-BGH-0001',
                capacity: { value: '3000', unit: 'FRIGORIAS_H' },
                location: 'Living',
              },
              {
                type: 'SPLIT',
                brand: 'Surrey',
                serialNumber: 'DEMO-SUR-0002',
                capacity: { value: '2250', unit: 'FRIGORIAS_H' },
                location: 'Dormitorio principal',
              },
              // Equipo viejo, con datos incompletos (HU-02).
              { type: 'WINDOW', location: 'Cocina', notes: 'Equipo antiguo, sin placa legible.' },
            ],
          },
        ],
      },
      {
        type: 'BUSINESS',
        displayName: 'Panadería La Espiga',
        contactName: 'María Gómez',
        contactPhone: '+54 11 5555-0122',
        sites: [
          {
            name: 'Local',
            streetAddress: 'Av. Mitre 845',
            locality: 'Avellaneda',
            province: 'Buenos Aires',
            accessNotes: 'Abren a las 6. Evitar visitas de 7 a 10 (horario pico).',
            equipment: [
              {
                type: 'FLOOR_CEILING',
                brand: 'Carrier',
                serialNumber: 'DEMO-CAR-0003',
                capacity: { value: '9000', unit: 'FRIGORIAS_H' },
                location: 'Salón de ventas',
              },
              { type: 'REFRIGERATION', location: 'Cámara de frío', notes: 'Cámara de masas. Sin datos de placa.' },
            ],
          },
          { name: 'Depósito', streetAddress: '25 de Mayo 300', locality: 'Avellaneda', province: 'Buenos Aires', equipment: [] },
        ],
      },
      {
        type: 'BUSINESS',
        displayName: 'Consorcio Rivadavia 4520',
        contactName: 'Roberto Díaz (encargado)',
        contactPhone: '+54 11 5555-0133',
        sites: [
          {
            streetAddress: 'Av. Rivadavia 4520',
            locality: 'CABA',
            postalCode: 'C1424',
            accessNotes: 'Pedir la llave de la terraza al encargado.',
            equipment: [
              {
                type: 'ROOFTOP',
                brand: 'Carrier',
                serialNumber: 'DEMO-CAR-0004',
                capacity: { value: '10', unit: 'TR' },
                location: 'Terraza',
              },
            ],
          },
        ],
      },
    ],
    workOrders: [
      {
        customer: 'Juan Pérez',
        equipment: 'DEMO-BGH-0001',
        serviceType: 'PREVENTIVE_MAINTENANCE',
        description: 'Mantenimiento anual antes del verano.',
        day: -20,
        window: ['09:00', '11:00'],
        assignee: 'diego@climasur.example',
        createdBy: 'carlos@climasur.example',
        path: ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED'],
        checklistDone: 'all',
        resultSummary: 'Limpieza completa de filtros y serpentinas. Desagüe destapado. El equipo enfría bien.',
        materials: '1 · Limpiador de serpentinas en aerosol',
      },
      {
        customer: 'Juan Pérez',
        equipment: 'DEMO-BGH-0001',
        serviceType: 'INSPECTION',
        description: 'Revisar ruido en la unidad exterior.',
        day: -5,
        window: ['15:00', '17:00'],
        assignee: 'diego@climasur.example',
        createdBy: 'carlos@climasur.example',
        path: ['SCHEDULED', 'CANCELLED'],
        reasons: { CANCELLED: 'El cliente avisó que el ruido se fue solo y canceló la visita.' },
      },
      {
        customer: 'Consorcio Rivadavia 4520',
        equipment: 'DEMO-CAR-0004',
        serviceType: 'REPAIR',
        priority: 'HIGH',
        description: 'El rooftop corta a los pocos minutos de arrancar.',
        day: -2,
        window: ['08:00', '10:00'],
        assignee: 'diego@climasur.example',
        createdBy: 'ana@climasur.example',
        path: ['SCHEDULED', 'IN_PROGRESS', 'ON_HOLD'],
        reasons: { ON_HOLD: 'Falta repuesto: capacitor de marcha. Se pidió al proveedor.' },
        checklistDone: 2,
      },
      {
        customer: 'Juan Pérez',
        equipment: 'Cocina',
        serviceType: 'REPAIR',
        description: 'El equipo de ventana no enciende.',
        day: -1,
        window: ['10:00', '12:00'],
        assignee: 'diego@climasur.example',
        createdBy: 'carlos@climasur.example',
        path: ['SCHEDULED', 'IN_PROGRESS', 'WAITING_APPROVAL'],
        reasons: { WAITING_APPROVAL: 'Hay que cambiar la plaqueta de control. Pasar presupuesto al cliente.' },
        checklistDone: 2,
      },
      {
        customer: 'Panadería La Espiga',
        site: 'Local',
        equipment: 'DEMO-CAR-0003',
        serviceType: 'REPAIR',
        priority: 'HIGH',
        description: 'Gotea agua sobre el mostrador.',
        day: 0,
        window: ['09:00', '11:00'],
        assignee: 'diego@climasur.example',
        createdBy: 'carlos@climasur.example',
        path: ['SCHEDULED', 'IN_PROGRESS'],
        checklistDone: 2,
      },
      {
        customer: 'Panadería La Espiga',
        site: 'Local',
        equipment: 'Cámara de frío',
        serviceType: 'INSPECTION',
        priority: 'URGENT',
        description: 'La cámara no llega a temperatura desde anoche.',
        day: 0,
        window: ['14:00', '16:00'],
        assignee: 'diego@climasur.example',
        createdBy: 'ana@climasur.example',
        path: ['SCHEDULED'],
      },
      {
        customer: 'Juan Pérez',
        equipment: 'DEMO-SUR-0002',
        serviceType: 'REPAIR',
        description: 'No enfría: tira aire a temperatura ambiente.',
        day: 0,
        window: ['16:00', '18:00'],
        assignee: 'lucia@tecnica.example',
        createdBy: 'carlos@climasur.example',
        path: ['SCHEDULED'],
      },
      {
        customer: 'Consorcio Rivadavia 4520',
        equipment: 'DEMO-CAR-0004',
        serviceType: 'PREVENTIVE_MAINTENANCE',
        description: 'Mantenimiento trimestral del rooftop.',
        day: 1,
        window: ['08:30', '12:00'],
        assignee: 'diego@climasur.example',
        createdBy: 'carlos@climasur.example',
        path: ['SCHEDULED'],
      },
      {
        customer: 'Panadería La Espiga',
        site: 'Depósito',
        serviceType: 'INSTALLATION',
        priority: 'LOW',
        description: 'Quieren instalar un split en el depósito. Visitar para relevar el lugar.',
        createdBy: 'carlos@climasur.example',
        path: ['DRAFT'],
      },
    ],
    maintenancePlans: [
      {
        customer: 'Panadería La Espiga',
        site: 'Local',
        equipment: 'Cámara de frío',
        dueDay: -17,
        intervalMonths: 3,
        status: 'PENDING',
        createdBy: 'ana@climasur.example',
        createdDay: -60,
      },
      {
        customer: 'Juan Pérez',
        equipment: 'DEMO-SUR-0002',
        dueDay: 5,
        status: 'CONTACTED',
        createdBy: 'carlos@climasur.example',
        createdDay: -40,
        contacts: [
          { day: -2, time: '10:15', channel: 'WHATSAPP', outcome: 'NO_ANSWER', by: 'carlos@climasur.example' },
        ],
      },
      {
        customer: 'Juan Pérez',
        equipment: 'DEMO-BGH-0001',
        intervalMonths: 6,
        status: 'PENDING',
        createdBy: 'diego@climasur.example',
        sourceOrder: 1,
      },
      {
        customer: 'Consorcio Rivadavia 4520',
        equipment: 'DEMO-CAR-0004',
        dueDay: -16,
        intervalMonths: 6,
        status: 'CONFIRMED',
        createdBy: 'ana@climasur.example',
        createdDay: -90,
        confirmedOrder: 8,
        confirmedBy: 'carlos@climasur.example',
        contacts: [
          {
            day: -15,
            time: '11:00',
            channel: 'WHATSAPP',
            outcome: 'CALL_BACK',
            by: 'carlos@climasur.example',
            note: 'El encargado lo consulta con la administración.',
          },
        ],
      },
      {
        customer: 'Juan Pérez',
        equipment: 'Cocina',
        dueDay: -7,
        status: 'DISMISSED',
        createdBy: 'carlos@climasur.example',
        createdDay: -45,
        dismissReason: 'Va a cambiar el equipo por un split.',
        contacts: [{ day: -7, time: '12:30', channel: 'PHONE', outcome: 'DECLINED', by: 'carlos@climasur.example' }],
      },
    ],
  },
  {
    name: 'Frío Norte Climatización',
    slug: 'frionorte',
    timezone: 'America/Argentina/Cordoba',
    primaryColor: '#B45309',
    contactEmail: 'hola@frionorte.example',
    contactPhone: '+54 351 455-0202',
    members: [
      { email: 'bruno@frionorte.example', role: 'OWNER' },
      { email: 'lucia@tecnica.example', role: 'COORDINATOR' },
      { email: 'martin@frionorte.example', role: 'TECHNICIAN', invited: true },
    ],
    customers: [
      {
        type: 'BUSINESS',
        displayName: 'Estudio Contable Ferreyra',
        contactName: 'Laura Ferreyra',
        contactPhone: '+54 351 555-0144',
        contactEmail: 'administracion@ferreyra.example',
        sites: [
          {
            name: 'Oficinas',
            streetAddress: 'Bv. San Juan 450',
            addressDetails: 'Piso 3',
            locality: 'Córdoba',
            province: 'Córdoba',
            postalCode: 'X5000',
            equipment: [
              {
                type: 'CASSETTE',
                brand: 'LG',
                serialNumber: 'DEMO-LG-0005',
                capacity: { value: '18000', unit: 'BTU_H' },
                location: 'Sala de reuniones',
              },
              {
                type: 'SPLIT',
                brand: 'Midea',
                serialNumber: 'DEMO-MID-0006',
                capacity: { value: '12000', unit: 'BTU_H' },
                location: 'Oficina 1',
              },
              {
                type: 'SPLIT',
                brand: 'Midea',
                serialNumber: 'DEMO-MID-0007',
                capacity: { value: '12000', unit: 'BTU_H' },
                location: 'Oficina 2',
              },
            ],
          },
        ],
      },
      {
        type: 'PERSON',
        displayName: 'Sofía Herrera',
        contactPhone: '+54 351 555-0155',
        sites: [
          {
            name: 'Departamento',
            streetAddress: 'Av. Colón 1200',
            addressDetails: '8° A',
            locality: 'Córdoba',
            province: 'Córdoba',
            equipment: [
              {
                type: 'MULTI_SPLIT',
                brand: 'Samsung',
                serialNumber: 'DEMO-SAM-0008',
                capacity: { value: '5.3', unit: 'KW' },
                location: 'Living y dormitorio',
              },
            ],
          },
          {
            name: 'Casa de fin de semana',
            streetAddress: 'Los Álamos 75',
            locality: 'Villa Carlos Paz',
            province: 'Córdoba',
            accessNotes: 'Coordinar visita con anticipación: solo hay alguien los fines de semana.',
            equipment: [{ type: 'HEAT_PUMP', location: 'Galería' }],
          },
        ],
      },
    ],
    workOrders: [
      {
        customer: 'Sofía Herrera',
        equipment: 'DEMO-SAM-0008',
        serviceType: 'REPAIR',
        description: 'Una de las unidades interiores no arranca.',
        day: -10,
        window: ['10:00', '12:00'],
        assignee: 'bruno@frionorte.example',
        createdBy: 'bruno@frionorte.example',
        path: ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED'],
        checklistDone: 'all',
        resultSummary: 'Sensor de temperatura del dormitorio flojo. Se ajustó y se probaron las dos unidades.',
      },
      {
        customer: 'Estudio Contable Ferreyra',
        equipment: 'DEMO-LG-0005',
        serviceType: 'PREVENTIVE_MAINTENANCE',
        description: 'Mantenimiento del cassette de la sala de reuniones.',
        day: 0,
        window: ['11:00', '13:00'],
        assignee: 'bruno@frionorte.example',
        createdBy: 'lucia@tecnica.example',
        path: ['SCHEDULED'],
      },
    ],
    maintenancePlans: [
      {
        customer: 'Estudio Contable Ferreyra',
        equipment: 'DEMO-MID-0006',
        dueDay: -12,
        intervalMonths: 6,
        status: 'PENDING',
        createdBy: 'bruno@frionorte.example',
        createdDay: -50,
      },
      {
        customer: 'Sofía Herrera',
        equipment: 'DEMO-SAM-0008',
        dueDay: 11,
        status: 'PENDING',
        createdBy: 'bruno@frionorte.example',
        sourceOrder: 1,
        note: 'Revisar el sensor del dormitorio que se ajustó.',
      },
    ],
  },
];

/**
 * Carga (o recarga) los datos demo. Idempotente: borra antes solo las empresas
 * y personas demo, sin tocar el resto. Corre con el rol dueño de las tablas,
 * como las migraciones (no está sujeto a RLS).
 */
export async function seedDemo(
  db: PrismaClient,
  hashPassword: (password: string) => Promise<string>,
): Promise<DemoInvitation[]> {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const slugs = DEMO_COMPANIES.map((c) => c.slug);
  const emails = DEMO_PEOPLE.map((p) => p.email);

  const invitations: DemoInvitation[] = [];
  await db.$transaction(async (tx) => {
    // ON DELETE RESTRICT: se borra de las hojas a la raíz.
    const demoTenant = { tenant: { slug: { in: slugs } } };
    await tx.tenantInvitation.deleteMany({ where: demoTenant });
    await tx.maintenanceContact.deleteMany({ where: demoTenant });
    await tx.maintenancePlan.deleteMany({ where: demoTenant });
    await tx.workOrderEvent.deleteMany({ where: { workOrder: demoTenant } });
    await tx.workOrderChecklistItem.deleteMany({ where: { workOrder: demoTenant } });
    await tx.workOrder.deleteMany({ where: demoTenant });
    await tx.tenantCounter.deleteMany({ where: demoTenant });
    await tx.equipment.deleteMany({ where: demoTenant });
    await tx.customerSite.deleteMany({ where: demoTenant });
    await tx.customer.deleteMany({ where: demoTenant });
    await tx.tenantMembership.deleteMany({
      where: { OR: [{ tenant: { slug: { in: slugs } } }, { user: { email: { in: emails } } }] },
    });
    await tx.tenant.deleteMany({ where: { slug: { in: slugs } } });
    await tx.user.deleteMany({ where: { email: { in: emails } } });

    const userIds = new Map<string, string>();
    for (const person of DEMO_PEOPLE.filter((p) => !p.invited)) {
      const user = await tx.user.create({
        data: { email: person.email, displayName: person.displayName, passwordHash },
        select: { id: true },
      });
      userIds.set(person.email, user.id);
    }

    for (const company of DEMO_COMPANIES) {
      const tenant = await tx.tenant.create({
        data: {
          name: company.name,
          slug: company.slug,
          timezone: company.timezone,
          settings: {
            create: {
              primaryColor: company.primaryColor,
              contactEmail: company.contactEmail,
              contactPhone: company.contactPhone,
            },
          },
          memberships: {
            create: company.members
              .filter((member) => !member.invited)
              .map((member) => ({ userId: userIds.get(member.email)!, role: member.role, status: 'ACTIVE' as const })),
          },
        },
        select: { id: true, memberships: { select: { id: true, userId: true } } },
      });
      await createCustomers(tx, tenant.id, company.customers);
      const memberIds = new Map(
        tenant.memberships.map((m) => [[...userIds].find(([, id]) => id === m.userId)![0], m.id]),
      );
      await createWorkOrders(tx, tenant.id, company, memberIds);
      await createMaintenancePlans(tx, tenant.id, company, memberIds);

      const owner = company.members.find((m) => m.role === 'OWNER')!;
      for (const member of company.members.filter((m) => m.invited)) {
        const { token, hash } = newInvitationToken();
        await tx.tenantInvitation.create({
          data: {
            tenantId: tenant.id,
            email: member.email,
            role: member.role,
            tokenHash: hash,
            expiresAt: invitationExpiry(),
            invitedByMembershipId: memberIds.get(owner.email)!,
          },
        });
        invitations.push({ slug: company.slug, email: member.email, token });
      }
    }
  });
  return invitations;
}

type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

async function createCustomers(tx: Tx, tenantId: string, customers: DemoCustomer[]): Promise<void> {
  for (const { sites, ...customer } of customers) {
    const { id: customerId } = await tx.customer.create({ data: { tenantId, ...customer }, select: { id: true } });
    for (const { equipment, ...site } of sites) {
      const { id: customerSiteId } = await tx.customerSite.create({
        data: { tenantId, customerId, ...site },
        select: { id: true },
      });
      await tx.equipment.createMany({
        data: equipment.map(({ capacity, ...item }) => ({
          tenantId,
          customerSiteId,
          ...item,
          capacityValue: capacity?.value ?? null,
          capacityUnit: capacity?.unit ?? null,
        })),
      });
    }
  }
}

/** Fecha local (YYYY-MM-DD) de hoy + `days` en la zona horaria dada. */
function localDate(timeZone: string, days: number, now: Date): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Instante UTC de una fecha y hora locales de la zona dada. */
function localInstant(timeZone: string, ymd: string, hhmm: string): Date {
  const guess = new Date(`${ymd}T${hhmm}:00Z`);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(guess)
      .map((p) => [p.type, p.value]),
  );
  const shown = Date.UTC(+parts.year!, +parts.month! - 1, +parts.day!, +parts.hour!, +parts.minute!);
  return new Date(guess.getTime() - (shown - guess.getTime()));
}

const minutes = (date: Date, n: number) => new Date(date.getTime() + n * 60_000);
const notAfter = (date: Date, limit: Date) => (date > limit ? limit : date);

async function createWorkOrders(
  tx: Tx,
  tenantId: string,
  company: DemoCompany,
  memberIds: Map<string, string>,
): Promise<void> {
  const now = new Date();
  const member = (email: string) => memberIds.get(email) ?? fail(`${email} no es miembro de ${company.slug}`);

  for (const [index, order] of company.workOrders.entries()) {
    const site = await tx.customerSite.findFirstOrThrow({
      where: { tenantId, customer: { displayName: order.customer }, ...(order.site ? { name: order.site } : {}) },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    const equipment = order.equipment
      ? await tx.equipment.findFirstOrThrow({
          where: {
            tenantId,
            customerSiteId: site.id,
            OR: [{ serialNumber: order.equipment }, { location: order.equipment }],
          },
          select: { id: true },
        })
      : null;

    const ymd = order.day === undefined ? null : localDate(company.timezone, order.day, now);
    const [windowStart, windowEnd] = order.window ?? [];
    const visit = ymd ? localInstant(company.timezone, ymd, windowStart ?? '09:00') : now;
    // Alta dos días antes de la visita; si eso cae en el futuro, hace un rato.
    const createdAt = notAfter(minutes(visit, -2 * 24 * 60), minutes(now, -60));
    const assignee = order.assignee ? member(order.assignee) : null;
    const creator = member(order.createdBy);
    const final = order.path.at(-1)!;

    // Momento de cada estado: arranca a la hora de la visita (nunca en el futuro).
    const startedAt = order.path.includes('IN_PROGRESS') ? notAfter(visit, minutes(now, -45)) : null;
    const at = (status: WorkOrderStatus): Date => {
      if (status === 'IN_PROGRESS') return startedAt!;
      if (status === 'COMPLETED') return notAfter(minutes(startedAt!, 90), now);
      if (startedAt) return notAfter(minutes(startedAt, 40), now);
      return notAfter(minutes(createdAt, 60), now);
    };

    const items = checklistFor(order.serviceType);
    const doneCount = order.checklistDone === 'all' ? items.length : (order.checklistDone ?? 0);
    const completedAt = final === 'COMPLETED' ? at('COMPLETED') : null;

    const { id: workOrderId } = await tx.workOrder.create({
      data: {
        tenantId,
        number: index + 1,
        customerSiteId: site.id,
        equipmentId: equipment?.id ?? null,
        serviceType: order.serviceType,
        priority: order.priority ?? 'NORMAL',
        status: final,
        description: order.description,
        scheduledDate: ymd ? new Date(`${ymd}T00:00:00Z`) : null,
        windowStart: windowStart ? new Date(`1970-01-01T${windowStart}:00Z`) : null,
        windowEnd: windowEnd ? new Date(`1970-01-01T${windowEnd}:00Z`) : null,
        assignedMembershipId: assignee,
        resultSummary: order.resultSummary ?? null,
        materials: order.materials ?? null,
        startedAt,
        completedAt,
        version: order.path.length,
        createdByMembershipId: creator,
        createdAt,
      },
      select: { id: true },
    });

    await tx.workOrderChecklistItem.createMany({
      data: items.map((item, i) => {
        const done = i < doneCount;
        return {
          tenantId,
          workOrderId,
          ...item,
          done,
          doneByMembershipId: done ? assignee : null,
          doneAt: done ? notAfter(minutes(startedAt ?? now, 10 * (i + 1)), completedAt ?? now) : null,
        };
      }),
    });

    await tx.workOrderEvent.createMany({
      data: [
        {
          tenantId,
          workOrderId,
          kind: 'CREATED' as const,
          toStatus: order.path[0]!,
          actorMembershipId: creator,
          createdAt,
        },
        ...order.path.slice(1).map((status, i) => ({
          tenantId,
          workOrderId,
          kind: 'STATUS_CHANGED' as const,
          fromStatus: order.path[i]!,
          toStatus: status,
          reason: order.reasons?.[status] ?? null,
          // La oficina cancela; el técnico empieza, pausa y finaliza.
          actorMembershipId: status === 'CANCELLED' || !assignee ? creator : assignee,
          createdAt: at(status),
        })),
      ],
    });
  }

  if (company.workOrders.length > 0) {
    await tx.tenantCounter.create({
      data: { tenantId, name: 'work_order_number', value: company.workOrders.length },
    });
  }
}

async function createMaintenancePlans(
  tx: Tx,
  tenantId: string,
  company: DemoCompany,
  memberIds: Map<string, string>,
): Promise<void> {
  const now = new Date();
  const member = (email: string) => memberIds.get(email) ?? fail(`${email} no es miembro de ${company.slug}`);
  const order = (number: number) =>
    tx.workOrder.findUniqueOrThrow({
      where: { tenantId_number: { tenantId, number } },
      select: { id: true, scheduledDate: true, completedAt: true, createdAt: true, equipmentId: true },
    });
  const at = (day: number, time: string) =>
    notAfter(localInstant(company.timezone, localDate(company.timezone, day, now), time), minutes(now, -30));

  for (const plan of company.maintenancePlans) {
    const site = await tx.customerSite.findFirstOrThrow({
      where: { tenantId, customer: { displayName: plan.customer }, ...(plan.site ? { name: plan.site } : {}) },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    const { id: equipmentId } = await tx.equipment.findFirstOrThrow({
      where: { tenantId, customerSiteId: site.id, OR: [{ serialNumber: plan.equipment }, { location: plan.equipment }] },
      select: { id: true },
    });
    const source = plan.sourceOrder ? await order(plan.sourceOrder) : null;
    const confirmed = plan.confirmedOrder ? await order(plan.confirmedOrder) : null;
    for (const linked of [source, confirmed]) {
      if (linked && linked.equipmentId !== equipmentId) fail(`La orden del plan de ${plan.equipment} es de otro equipo`);
    }

    // Sugerido al finalizar la orden de origen, o cargado a mano `createdDay` días atrás.
    const createdAt = source?.completedAt ?? at(plan.createdDay ?? -30, '10:00');
    const dueOn =
      plan.dueDay !== undefined
        ? localDate(company.timezone, plan.dueDay, now)
        : addMonths(source!.scheduledDate!.toISOString().slice(0, 10), plan.intervalMonths ?? fail('Falta el intervalo'));

    const contacts = (plan.contacts ?? []).map((contact) => ({
      tenantId,
      channel: contact.channel,
      outcome: contact.outcome,
      note: contact.note ?? null,
      contactedAt: at(contact.day, contact.time),
      contactedByMembershipId: member(contact.by),
    }));
    // Al confirmar se registra el «Confirmó» en el mismo momento en que se crea la orden.
    if (confirmed) {
      contacts.push({
        tenantId,
        channel: 'PHONE',
        outcome: 'CONFIRMED',
        note: null,
        contactedAt: confirmed.createdAt,
        contactedByMembershipId: member(plan.confirmedBy ?? plan.createdBy),
      });
    }
    const closing = plan.status === 'CONFIRMED' || plan.status === 'DISMISSED' ? contacts.at(-1) : undefined;
    if ((plan.status === 'CONFIRMED' || plan.status === 'DISMISSED') && !closing) fail('Un plan cerrado necesita su contacto');

    const { id: maintenancePlanId } = await tx.maintenancePlan.create({
      data: {
        tenantId,
        equipmentId,
        dueOn: new Date(`${dueOn}T00:00:00Z`),
        intervalMonths: plan.intervalMonths ?? null,
        status: plan.status,
        note: plan.note ?? null,
        sourceWorkOrderId: source?.id ?? null,
        confirmedWorkOrderId: confirmed?.id ?? null,
        dismissReason: plan.dismissReason ?? null,
        closedAt: closing?.contactedAt ?? null,
        closedByMembershipId: closing?.contactedByMembershipId ?? null,
        version: 1 + contacts.length,
        createdByMembershipId: member(plan.createdBy),
        createdAt,
      },
      select: { id: true },
    });
    await tx.maintenanceContact.createMany({
      data: contacts.map((contact) => ({ ...contact, maintenancePlanId, createdAt: contact.contactedAt })),
    });
  }
}

function fail(message: string): never {
  throw new Error(message);
}
