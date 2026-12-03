-- CreateEnum
CREATE TYPE "customer_type" AS ENUM ('PERSON', 'BUSINESS');

-- CreateEnum
CREATE TYPE "equipment_type" AS ENUM ('SPLIT', 'MULTI_SPLIT', 'WINDOW', 'PORTABLE', 'FLOOR_CEILING', 'CASSETTE', 'DUCTED', 'ROOFTOP', 'VRF', 'CHILLER', 'HEAT_PUMP', 'BOILER', 'REFRIGERATION', 'OTHER');

-- CreateEnum
CREATE TYPE "capacity_unit" AS ENUM ('FRIGORIAS_H', 'BTU_H', 'KW', 'TR');

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "type" "customer_type" NOT NULL,
    "display_name" VARCHAR(160) NOT NULL,
    "contact_name" VARCHAR(120),
    "contact_phone" VARCHAR(40),
    "contact_email" VARCHAR(254),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_sites" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "name" VARCHAR(80),
    "street_address" VARCHAR(160) NOT NULL,
    "address_details" VARCHAR(80),
    "locality" VARCHAR(80) NOT NULL,
    "province" VARCHAR(80),
    "postal_code" VARCHAR(12),
    "access_notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_sites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_site_id" UUID NOT NULL,
    "type" "equipment_type" NOT NULL,
    "brand" VARCHAR(60),
    "model" VARCHAR(80),
    "serial_number" VARCHAR(80),
    "capacity_value" DECIMAL(10,2),
    "capacity_unit" "capacity_unit",
    "location" VARCHAR(120),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "equipment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenant_id_id_key" ON "customers"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "customer_sites_tenant_id_customer_id_idx" ON "customer_sites"("tenant_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_sites_tenant_id_id_key" ON "customer_sites"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "equipment_tenant_id_customer_site_id_idx" ON "equipment"("tenant_id", "customer_site_id");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_tenant_id_id_key" ON "equipment"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_sites" ADD CONSTRAINT "customer_sites_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_sites" ADD CONSTRAINT "customer_sites_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_tenant_id_customer_site_id_fkey" FOREIGN KEY ("tenant_id", "customer_site_id") REFERENCES "customer_sites"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Invariantes adicionales (SQL manual: Prisma no expresa CHECK constraints)
-- ---------------------------------------------------------------------------

-- Obligatorios sin valores en blanco; opcionales: nulos o con contenido.
ALTER TABLE "customers" ADD CONSTRAINT "customers_display_name_not_blank_chk" CHECK (length(btrim("display_name")) > 0);
ALTER TABLE "customers" ADD CONSTRAINT "customers_optional_not_blank_chk" CHECK (
  ("contact_name" IS NULL OR length(btrim("contact_name")) > 0)
  AND ("contact_phone" IS NULL OR length(btrim("contact_phone")) > 0)
  AND ("contact_email" IS NULL OR length(btrim("contact_email")) > 0)
);
ALTER TABLE "customers" ADD CONSTRAINT "customers_contact_email_lowercase_chk" CHECK ("contact_email" = lower("contact_email"));
ALTER TABLE "customers" ADD CONSTRAINT "customers_notes_length_chk" CHECK (char_length("notes") <= 2000);

ALTER TABLE "customer_sites" ADD CONSTRAINT "customer_sites_required_not_blank_chk" CHECK (
  length(btrim("street_address")) > 0 AND length(btrim("locality")) > 0
);
ALTER TABLE "customer_sites" ADD CONSTRAINT "customer_sites_optional_not_blank_chk" CHECK (
  ("name" IS NULL OR length(btrim("name")) > 0)
  AND ("address_details" IS NULL OR length(btrim("address_details")) > 0)
  AND ("province" IS NULL OR length(btrim("province")) > 0)
  AND ("postal_code" IS NULL OR length(btrim("postal_code")) > 0)
);
ALTER TABLE "customer_sites" ADD CONSTRAINT "customer_sites_access_notes_length_chk" CHECK (char_length("access_notes") <= 1000);

ALTER TABLE "equipment" ADD CONSTRAINT "equipment_optional_not_blank_chk" CHECK (
  ("brand" IS NULL OR length(btrim("brand")) > 0)
  AND ("model" IS NULL OR length(btrim("model")) > 0)
  AND ("serial_number" IS NULL OR length(btrim("serial_number")) > 0)
  AND ("location" IS NULL OR length(btrim("location")) > 0)
);
-- Valor y unidad van juntos; la capacidad es positiva.
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_capacity_chk" CHECK (
  ("capacity_value" IS NULL) = ("capacity_unit" IS NULL) AND ("capacity_value" IS NULL OR "capacity_value" > 0)
);
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_notes_length_chk" CHECK (char_length("notes") <= 2000);

-- ---------------------------------------------------------------------------
-- Row-Level Security (ADR-004, capa 3): solo la empresa activa.
-- ---------------------------------------------------------------------------

GRANT SELECT, INSERT, UPDATE, DELETE ON "customers", "customer_sites", "equipment" TO ciclo_app;

ALTER TABLE "customers" ENABLE ROW LEVEL SECURITY;
CREATE POLICY customers_isolation ON "customers"
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE "customer_sites" ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_sites_isolation ON "customer_sites"
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE "equipment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY equipment_isolation ON "equipment"
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());
