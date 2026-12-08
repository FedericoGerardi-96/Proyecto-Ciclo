-- CreateEnum
CREATE TYPE "work_order_status" AS ENUM ('DRAFT', 'SCHEDULED', 'IN_PROGRESS', 'WAITING_APPROVAL', 'ON_HOLD', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "service_type" AS ENUM ('INSTALLATION', 'PREVENTIVE_MAINTENANCE', 'REPAIR', 'INSPECTION', 'OTHER');

-- CreateEnum
CREATE TYPE "work_order_priority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "work_order_event_kind" AS ENUM ('CREATED', 'STATUS_CHANGED', 'ASSIGNMENT_CHANGED', 'SCHEDULE_CHANGED', 'EQUIPMENT_CHANGED');

-- CreateTable
CREATE TABLE "work_orders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "customer_site_id" UUID NOT NULL,
    "equipment_id" UUID,
    "service_type" "service_type" NOT NULL,
    "priority" "work_order_priority" NOT NULL DEFAULT 'NORMAL',
    "status" "work_order_status" NOT NULL DEFAULT 'DRAFT',
    "description" TEXT NOT NULL,
    "scheduled_date" DATE,
    "window_start" TIME(0),
    "window_end" TIME(0),
    "assigned_membership_id" UUID,
    "result_summary" TEXT,
    "materials" TEXT,
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_membership_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "work_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_checklist_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "work_order_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "label" VARCHAR(160) NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "note" VARCHAR(500),
    "done_by_membership_id" UUID,
    "done_at" TIMESTAMPTZ(6),

    CONSTRAINT "work_order_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "work_order_id" UUID NOT NULL,
    "kind" "work_order_event_kind" NOT NULL,
    "from_status" "work_order_status",
    "to_status" "work_order_status",
    "reason" TEXT,
    "actor_membership_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_order_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_counters" (
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "value" INTEGER NOT NULL,

    CONSTRAINT "tenant_counters_pkey" PRIMARY KEY ("tenant_id","name")
);

-- CreateIndex
CREATE INDEX "work_orders_tenant_id_status_idx" ON "work_orders"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "work_orders_tenant_id_scheduled_date_idx" ON "work_orders"("tenant_id", "scheduled_date");

-- CreateIndex
CREATE INDEX "work_orders_tenant_id_assigned_membership_id_scheduled_date_idx" ON "work_orders"("tenant_id", "assigned_membership_id", "scheduled_date");

-- CreateIndex
CREATE INDEX "work_orders_tenant_id_equipment_id_idx" ON "work_orders"("tenant_id", "equipment_id");

-- CreateIndex
CREATE INDEX "work_orders_tenant_id_customer_site_id_idx" ON "work_orders"("tenant_id", "customer_site_id");

-- CreateIndex
CREATE UNIQUE INDEX "work_orders_tenant_id_id_key" ON "work_orders"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "work_orders_tenant_id_number_key" ON "work_orders"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "work_order_checklist_items_tenant_id_work_order_id_idx" ON "work_order_checklist_items"("tenant_id", "work_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "work_order_checklist_items_work_order_id_position_key" ON "work_order_checklist_items"("work_order_id", "position");

-- CreateIndex
CREATE INDEX "work_order_events_tenant_id_work_order_id_created_at_idx" ON "work_order_events"("tenant_id", "work_order_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_tenant_id_customer_site_id_id_key" ON "equipment"("tenant_id", "customer_site_id", "id");

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_tenant_id_customer_site_id_fkey" FOREIGN KEY ("tenant_id", "customer_site_id") REFERENCES "customer_sites"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_tenant_id_customer_site_id_equipment_id_fkey" FOREIGN KEY ("tenant_id", "customer_site_id", "equipment_id") REFERENCES "equipment"("tenant_id", "customer_site_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_tenant_id_assigned_membership_id_fkey" FOREIGN KEY ("tenant_id", "assigned_membership_id") REFERENCES "tenant_memberships"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_tenant_id_created_by_membership_id_fkey" FOREIGN KEY ("tenant_id", "created_by_membership_id") REFERENCES "tenant_memberships"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_checklist_items" ADD CONSTRAINT "work_order_checklist_items_tenant_id_work_order_id_fkey" FOREIGN KEY ("tenant_id", "work_order_id") REFERENCES "work_orders"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_checklist_items" ADD CONSTRAINT "work_order_checklist_items_tenant_id_done_by_membership_id_fkey" FOREIGN KEY ("tenant_id", "done_by_membership_id") REFERENCES "tenant_memberships"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_events" ADD CONSTRAINT "work_order_events_tenant_id_work_order_id_fkey" FOREIGN KEY ("tenant_id", "work_order_id") REFERENCES "work_orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_events" ADD CONSTRAINT "work_order_events_tenant_id_actor_membership_id_fkey" FOREIGN KEY ("tenant_id", "actor_membership_id") REFERENCES "tenant_memberships"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_counters" ADD CONSTRAINT "tenant_counters_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Notas sobre las FK (ADR-004)
-- ---------------------------------------------------------------------------
-- * El equipo de una orden se referencia con (tenant_id, customer_site_id, equipment_id):
--   la base rechaza un equipo de otra sede o de otra empresa. Con equipment_id nulo
--   (equipo por identificar) la FK no aplica (MATCH SIMPLE).
-- * Si un equipo se mueve de sede (corrección de carga), ON UPDATE CASCADE lleva sus
--   órdenes a la sede nueva: el historial del equipo sigue en un solo lugar.
-- * Técnico asignado, creador, autor de eventos y de ítems: membresías de la misma empresa.

-- ---------------------------------------------------------------------------
-- Invariantes adicionales (SQL manual: Prisma no expresa CHECK constraints)
-- ---------------------------------------------------------------------------

ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_number_positive_chk" CHECK ("number" > 0);
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_version_positive_chk" CHECK ("version" > 0);
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_description_chk" CHECK (
  length(btrim("description")) > 0 AND char_length("description") <= 2000
);
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_optional_text_chk" CHECK (
  ("result_summary" IS NULL OR (length(btrim("result_summary")) > 0 AND char_length("result_summary") <= 4000))
  AND ("materials" IS NULL OR (length(btrim("materials")) > 0 AND char_length("materials") <= 2000))
);
-- Ventana horaria: solo con fecha; el fin, solo con inicio y después de él.
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_window_chk" CHECK (
  ("window_start" IS NULL OR "scheduled_date" IS NOT NULL)
  AND ("window_end" IS NULL OR ("window_start" IS NOT NULL AND "window_end" > "window_start"))
);
-- Fuera de borrador (y de una cancelación desde borrador) la orden tiene fecha y técnico.
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_scheduled_chk" CHECK (
  "status" IN ('DRAFT', 'CANCELLED')
  OR ("scheduled_date" IS NOT NULL AND "assigned_membership_id" IS NOT NULL)
);
-- Empezada = tiene inicio; finalizada = tiene fin y resultado.
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_started_chk" CHECK (
  "status" NOT IN ('IN_PROGRESS', 'ON_HOLD', 'WAITING_APPROVAL', 'COMPLETED') OR "started_at" IS NOT NULL
);
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_completed_chk" CHECK (
  ("status" = 'COMPLETED') = ("completed_at" IS NOT NULL)
  AND ("status" <> 'COMPLETED' OR "result_summary" IS NOT NULL)
);

ALTER TABLE "work_order_checklist_items" ADD CONSTRAINT "work_order_checklist_items_position_chk" CHECK ("position" > 0);
ALTER TABLE "work_order_checklist_items" ADD CONSTRAINT "work_order_checklist_items_text_chk" CHECK (
  length(btrim("label")) > 0 AND ("note" IS NULL OR length(btrim("note")) > 0)
);
-- Marcado = sabemos quién y cuándo; sin marcar = ninguno de los dos.
ALTER TABLE "work_order_checklist_items" ADD CONSTRAINT "work_order_checklist_items_done_chk" CHECK (
  "done" = ("done_at" IS NOT NULL) AND "done" = ("done_by_membership_id" IS NOT NULL)
);

ALTER TABLE "work_order_events" ADD CONSTRAINT "work_order_events_reason_chk" CHECK (
  "reason" IS NULL OR (length(btrim("reason")) > 0 AND char_length("reason") <= 1000)
);
-- Un cambio de estado dice desde y hacia dónde (el alta, solo hacia dónde).
ALTER TABLE "work_order_events" ADD CONSTRAINT "work_order_events_status_chk" CHECK (
  CASE "kind"
    WHEN 'STATUS_CHANGED' THEN "from_status" IS NOT NULL AND "to_status" IS NOT NULL AND "from_status" <> "to_status"
    WHEN 'CREATED' THEN "from_status" IS NULL AND "to_status" IS NOT NULL
    ELSE "from_status" IS NULL AND "to_status" IS NULL
  END
);

ALTER TABLE "tenant_counters" ADD CONSTRAINT "tenant_counters_value_chk" CHECK ("value" >= 0);
ALTER TABLE "tenant_counters" ADD CONSTRAINT "tenant_counters_name_chk" CHECK ("name" ~ '^[a-z][a-z0-9_]*$');

-- ---------------------------------------------------------------------------
-- Permisos y Row-Level Security (ADR-004, capa 3): solo la empresa activa.
-- El historial de una orden solo se agrega: la API no puede editarlo ni borrarlo.
-- ---------------------------------------------------------------------------

GRANT SELECT, INSERT, UPDATE, DELETE ON "work_orders", "work_order_checklist_items" TO ciclo_app;
GRANT SELECT, INSERT ON "work_order_events" TO ciclo_app;
GRANT SELECT, INSERT, UPDATE ON "tenant_counters" TO ciclo_app;

ALTER TABLE "work_orders" ENABLE ROW LEVEL SECURITY;
CREATE POLICY work_orders_isolation ON "work_orders"
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE "work_order_checklist_items" ENABLE ROW LEVEL SECURITY;
CREATE POLICY work_order_checklist_items_isolation ON "work_order_checklist_items"
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE "work_order_events" ENABLE ROW LEVEL SECURITY;
CREATE POLICY work_order_events_isolation ON "work_order_events"
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE "tenant_counters" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_counters_isolation ON "tenant_counters"
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());
