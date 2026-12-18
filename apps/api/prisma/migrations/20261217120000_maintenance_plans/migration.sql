
-- CreateEnum
CREATE TYPE "maintenance_plan_status" AS ENUM ('PENDING', 'CONTACTED', 'CONFIRMED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "maintenance_contact_channel" AS ENUM ('WHATSAPP', 'PHONE', 'OTHER');

-- CreateEnum
CREATE TYPE "maintenance_contact_outcome" AS ENUM ('NO_ANSWER', 'CALL_BACK', 'CONFIRMED', 'DECLINED');

-- CreateTable
CREATE TABLE "maintenance_plans" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "due_on" DATE NOT NULL,
    "interval_months" SMALLINT,
    "status" "maintenance_plan_status" NOT NULL DEFAULT 'PENDING',
    "note" VARCHAR(500),
    "source_work_order_id" UUID,
    "confirmed_work_order_id" UUID,
    "dismiss_reason" VARCHAR(500),
    "closed_at" TIMESTAMPTZ(6),
    "closed_by_membership_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_membership_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "maintenance_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_contacts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "maintenance_plan_id" UUID NOT NULL,
    "channel" "maintenance_contact_channel" NOT NULL,
    "outcome" "maintenance_contact_outcome" NOT NULL,
    "note" VARCHAR(500),
    "contacted_at" TIMESTAMPTZ(6) NOT NULL,
    "contacted_by_membership_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "maintenance_plans_tenant_id_status_due_on_idx" ON "maintenance_plans"("tenant_id", "status", "due_on");

-- CreateIndex
CREATE INDEX "maintenance_plans_tenant_id_equipment_id_idx" ON "maintenance_plans"("tenant_id", "equipment_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_plans_tenant_id_id_key" ON "maintenance_plans"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_plans_tenant_id_confirmed_work_order_id_key" ON "maintenance_plans"("tenant_id", "confirmed_work_order_id");

-- CreateIndex
CREATE INDEX "maintenance_contacts_tenant_id_maintenance_plan_id_contacte_idx" ON "maintenance_contacts"("tenant_id", "maintenance_plan_id", "contacted_at");

-- AddForeignKey
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_tenant_id_equipment_id_fkey" FOREIGN KEY ("tenant_id", "equipment_id") REFERENCES "equipment"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_tenant_id_source_work_order_id_fkey" FOREIGN KEY ("tenant_id", "source_work_order_id") REFERENCES "work_orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_tenant_id_confirmed_work_order_id_fkey" FOREIGN KEY ("tenant_id", "confirmed_work_order_id") REFERENCES "work_orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_tenant_id_closed_by_membership_id_fkey" FOREIGN KEY ("tenant_id", "closed_by_membership_id") REFERENCES "tenant_memberships"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_tenant_id_created_by_membership_id_fkey" FOREIGN KEY ("tenant_id", "created_by_membership_id") REFERENCES "tenant_memberships"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_contacts" ADD CONSTRAINT "maintenance_contacts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_contacts" ADD CONSTRAINT "maintenance_contacts_tenant_id_maintenance_plan_id_fkey" FOREIGN KEY ("tenant_id", "maintenance_plan_id") REFERENCES "maintenance_plans"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_contacts" ADD CONSTRAINT "maintenance_contacts_tenant_id_contacted_by_membership_id_fkey" FOREIGN KEY ("tenant_id", "contacted_by_membership_id") REFERENCES "tenant_memberships"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- ---------------------------------------------------------------------------
-- Notas sobre las FK (ADR-004)
-- ---------------------------------------------------------------------------
-- * Equipo, órdenes de origen y confirmada, y personas: todos de la misma empresa.
-- * Si el equipo se mueve de sede, el plan lo acompaña (la FK es solo al equipo).
-- * Que la orden de origen y la confirmada sean del mismo equipo lo valida la API:
--   una FK con el equipo ataría el plan a cambios de la orden (equipo por identificar).

-- ---------------------------------------------------------------------------
-- Invariantes adicionales (SQL manual: Prisma no expresa CHECK ni índices parciales)
-- ---------------------------------------------------------------------------

-- Un solo plan abierto por equipo: sugerir otra fecha cambia la del abierto (§5.5.6).
CREATE UNIQUE INDEX "maintenance_plans_open_equipment_key" ON "maintenance_plans"("tenant_id", "equipment_id")
  WHERE "status" IN ('PENDING', 'CONTACTED');

ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_version_positive_chk" CHECK ("version" > 0);
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_interval_chk" CHECK (
  "interval_months" IS NULL OR "interval_months" BETWEEN 1 AND 60
);
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_text_chk" CHECK (
  ("note" IS NULL OR length(btrim("note")) > 0)
  AND ("dismiss_reason" IS NULL OR length(btrim("dismiss_reason")) > 0)
);
-- Confirmado = tiene la orden nueva; descartado = tiene motivo. Nada de eso en uno abierto.
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_confirmed_chk" CHECK (
  ("status" = 'CONFIRMED') = ("confirmed_work_order_id" IS NOT NULL)
);
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_dismissed_chk" CHECK (
  ("status" = 'DISMISSED') = ("dismiss_reason" IS NOT NULL)
);
-- Cerrado (confirmado o descartado) = sabemos quién y cuándo.
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_closed_chk" CHECK (
  ("status" IN ('CONFIRMED', 'DISMISSED')) = ("closed_at" IS NOT NULL)
  AND ("closed_at" IS NULL) = ("closed_by_membership_id" IS NULL)
);
-- La orden confirmada es otra, nunca la que originó la sugerencia (§5.5.5).
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_new_order_chk" CHECK (
  "confirmed_work_order_id" IS NULL OR "source_work_order_id" IS NULL
  OR "confirmed_work_order_id" <> "source_work_order_id"
);

ALTER TABLE "maintenance_contacts" ADD CONSTRAINT "maintenance_contacts_note_chk" CHECK (
  "note" IS NULL OR length(btrim("note")) > 0
);

-- ---------------------------------------------------------------------------
-- Permisos y Row-Level Security (ADR-004, capa 3): solo la empresa activa.
-- Los planes no se borran (se descartan) y los contactos solo se agregan.
-- ---------------------------------------------------------------------------

GRANT SELECT, INSERT, UPDATE ON "maintenance_plans" TO ciclo_app;
GRANT SELECT, INSERT ON "maintenance_contacts" TO ciclo_app;

ALTER TABLE "maintenance_plans" ENABLE ROW LEVEL SECURITY;
CREATE POLICY maintenance_plans_isolation ON "maintenance_plans"
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE "maintenance_contacts" ENABLE ROW LEVEL SECURITY;
CREATE POLICY maintenance_contacts_isolation ON "maintenance_contacts"
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());
