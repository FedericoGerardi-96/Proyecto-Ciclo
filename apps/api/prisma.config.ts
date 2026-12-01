import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Prisma 7 no carga .env por su cuenta. En desarrollo lo leemos con la API
// nativa de Node; en CI/producción las variables llegan del entorno.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // Datos demo (solo desarrollo); también lo corre `prisma migrate reset`.
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Las migraciones corren con el rol dueño de las tablas, nunca con el de la
    // API (ADR-004: la API no debe saltear RLS). `prisma generate` no necesita
    // conexión; migrate/status fallan con un error claro si falta la variable.
    url: process.env.DATABASE_MIGRATION_URL ?? '',
  },
});
