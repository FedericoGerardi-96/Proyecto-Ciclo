import { PrismaPg } from '@prisma/adapter-pg';
import { existsSync } from 'node:fs';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PasswordService } from '../src/modules/auth/password.service.js';
import { DEMO_COMPANIES, DEMO_PASSWORD, DEMO_PEOPLE, seedDemo } from './demo-seed.js';

/**
 * Carga los datos demo en la base de desarrollo: `pnpm db:seed`.
 * También lo corre `prisma migrate reset`. Nunca en producción.
 */
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const { DATABASE_MIGRATION_URL, NODE_ENV } = process.env;
if (NODE_ENV === 'production') {
  console.error('El seed de demostración no se ejecuta en producción.');
  process.exit(1);
}
if (!DATABASE_MIGRATION_URL) {
  console.error('Falta DATABASE_MIGRATION_URL (ver apps/api/.env.example).');
  process.exit(1);
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_MIGRATION_URL }) });
try {
  const passwords = new PasswordService();
  const invitations = await seedDemo(db, (password) => passwords.hash(password));

  console.log('Datos demo cargados (SIMULACIÓN, solo desarrollo).\n');
  for (const company of DEMO_COMPANIES) {
    console.log(`${company.name}  ·  X-Tenant: ${company.slug}  ·  color ${company.primaryColor}`);
    for (const member of company.members) {
      const person = DEMO_PEOPLE.find((p) => p.email === member.email)!;
      const note = member.invited ? '  (invitación pendiente, sin cuenta)' : '';
      console.log(`  ${member.role.padEnd(11)} ${person.displayName.padEnd(15)} ${person.email}${note}`);
    }
  }
  console.log(`\nContraseña de todas las cuentas demo: ${DEMO_PASSWORD}`);
  for (const invitation of invitations) {
    // El token solo existe ahora (la base guarda su hash): si se pierde, el propietario genera otro.
    console.log(`Enlace de invitación de ${invitation.email}: http://localhost:4200/invitacion#${invitation.token}`);
  }
} catch (error) {
  console.error('No se pudieron cargar los datos demo:', error);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
