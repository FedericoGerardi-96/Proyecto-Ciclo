import type { PrismaClient } from '../src/generated/prisma/client.js';
import type { MembershipRole, MembershipStatus } from '../src/generated/prisma/enums.js';

/**
 * Datos de demostración del Hito 1 (especificación §16): dos empresas
 * independientes, con marca distinta, y personas en cada rol.
 *
 * SIMULACIÓN: empresas, personas y teléfonos son ficticios. Los emails usan el
 * dominio reservado `.example`, que nunca recibe correo real.
 */
export const DEMO_PASSWORD = 'ciclo-demo-2026';

interface DemoMember {
  email: string;
  role: MembershipRole;
  status?: MembershipStatus;
}

interface DemoCompany {
  name: string;
  slug: string;
  timezone: string;
  primaryColor: string;
  contactEmail: string;
  contactPhone: string;
  members: DemoMember[];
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
    // Las membresías bloquean el borrado (ON DELETE RESTRICT): van primero.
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
      await tx.tenant.create({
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
      });
    }
  });
}
