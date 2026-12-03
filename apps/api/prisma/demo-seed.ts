import type { PrismaClient } from '../src/generated/prisma/client.js';
import type {
  CapacityUnit,
  CustomerType,
  EquipmentType,
  MembershipRole,
  MembershipStatus,
} from '../src/generated/prisma/enums.js';

/**
 * Datos de demostración (especificación §16). Hito 1: dos empresas
 * independientes, con marca distinta, y personas en cada rol. Hito 2: sus
 * clientes, sedes y equipos de climatización.
 *
 * SIMULACIÓN: empresas, personas, clientes, direcciones, teléfonos y números
 * de serie son ficticios. Los emails usan el
 * dominio reservado `.example`, que nunca recibe correo real.
 */
export const DEMO_PASSWORD = 'ciclo-demo-2026';

interface DemoMember {
  email: string;
  role: MembershipRole;
  status?: MembershipStatus;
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

interface DemoCompany {
  name: string;
  slug: string;
  timezone: string;
  primaryColor: string;
  contactEmail: string;
  contactPhone: string;
  members: DemoMember[];
  customers: DemoCustomer[];
}

interface DemoPerson {
  email: string;
  displayName: string;
  /** Sin contraseña: invitación pendiente (no puede iniciar sesión). */
  invited?: boolean;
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
      { email: 'martin@frionorte.example', role: 'TECHNICIAN', status: 'INVITED' },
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
  },
];

/**
 * Carga (o recarga) los datos demo. Idempotente: borra antes solo las empresas
 * y personas demo, sin tocar el resto. Corre con el rol dueño de las tablas,
 * como las migraciones (no está sujeto a RLS).
 */
export async function seedDemo(db: PrismaClient, hashPassword: (password: string) => Promise<string>): Promise<void> {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const slugs = DEMO_COMPANIES.map((c) => c.slug);
  const emails = DEMO_PEOPLE.map((p) => p.email);

  await db.$transaction(async (tx) => {
    // ON DELETE RESTRICT: se borra de las hojas a la raíz.
    const demoTenant = { tenant: { slug: { in: slugs } } };
    await tx.equipment.deleteMany({ where: demoTenant });
    await tx.customerSite.deleteMany({ where: demoTenant });
    await tx.customer.deleteMany({ where: demoTenant });
    await tx.tenantMembership.deleteMany({
      where: { OR: [{ tenant: { slug: { in: slugs } } }, { user: { email: { in: emails } } }] },
    });
    await tx.tenant.deleteMany({ where: { slug: { in: slugs } } });
    await tx.user.deleteMany({ where: { email: { in: emails } } });

    const userIds = new Map<string, string>();
    for (const person of DEMO_PEOPLE) {
      const user = await tx.user.create({
        data: {
          email: person.email,
          displayName: person.displayName,
          passwordHash: person.invited ? null : passwordHash,
        },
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
            create: company.members.map((member) => ({
              userId: userIds.get(member.email)!,
              role: member.role,
              status: member.status ?? 'ACTIVE',
            })),
          },
        },
        select: { id: true },
      });
      await createCustomers(tx, tenant.id, company.customers);
    }
  });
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
