-- Qué cambió en cada evento (antes y después): {"from": …, "to": …}.
-- El historial es inmutable, así que guarda una copia de los datos tal como
-- eran: si después se renombra a la persona o se edita el equipo, no cambia.
ALTER TABLE "work_order_events" ADD COLUMN "changes" JSONB;

-- Solo en cambios de técnico, agenda o equipo; un cambio de estado ya tiene
-- sus columnas. Los permisos y la RLS de la tabla alcanzan a la columna nueva.
ALTER TABLE "work_order_events" ADD CONSTRAINT "work_order_events_changes_chk" CHECK (
  "changes" IS NULL
  OR (
    "kind" IN ('ASSIGNMENT_CHANGED', 'SCHEDULE_CHANGED', 'EQUIPMENT_CHANGED')
    AND jsonb_typeof("changes") = 'object'
    AND "changes" ? 'from' AND "changes" ? 'to'
  )
);
