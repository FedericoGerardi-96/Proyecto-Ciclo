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
  },
  datasource: {
    // `prisma generate` no necesita conexión; migrate/status sí y fallan con un
    // error claro si falta DATABASE_URL.
    url: process.env.DATABASE_URL ?? '',
  },
});
