-- Logo de cada empresa (HU-01, ADR-008). Va en tabla aparte para que leer la
-- configuración de marca no traiga la imagen; "tenant_settings.logo_object_key"
-- dice si hay logo y cuál es la versión vigente.

CREATE TABLE "tenant_logos" (
    "tenant_id" UUID NOT NULL,
    "content" BYTEA NOT NULL,
    "content_type" VARCHAR(20) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tenant_logos_pkey" PRIMARY KEY ("tenant_id")
);

ALTER TABLE "tenant_logos" ADD CONSTRAINT "tenant_logos_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Invariantes (SQL manual: Prisma no expresa CHECK). Mismos límites que la API.
ALTER TABLE "tenant_logos" ADD CONSTRAINT "tenant_logos_size_chk" CHECK (octet_length("content") BETWEEN 1 AND 524288);
ALTER TABLE "tenant_logos" ADD CONSTRAINT "tenant_logos_type_chk" CHECK ("content_type" IN ('image/png', 'image/jpeg'));

-- Solo la empresa activa, igual que "tenant_settings".
GRANT SELECT, INSERT, UPDATE, DELETE ON "tenant_logos" TO ciclo_app;
ALTER TABLE "tenant_logos" ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_logos_isolation ON "tenant_logos"
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());
