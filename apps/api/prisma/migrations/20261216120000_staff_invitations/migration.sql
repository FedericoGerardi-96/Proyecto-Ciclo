-- Invitaciones al personal por enlace (ADR-006).
-- Todo en una transacción: si la conversión de los datos viejos falla, no queda nada a medias.
BEGIN;

-- 1. Tabla -------------------------------------------------------------------

CREATE TABLE "tenant_invitations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "role" "membership_role" NOT NULL,
    "token_hash" BYTEA NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "invited_by_membership_id" UUID NOT NULL,
    "accepted_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_by_membership_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tenant_invitations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "tenant_invitations_token_hash_key" ON "tenant_invitations"("token_hash");
CREATE INDEX "tenant_invitations_tenant_id_created_at_idx" ON "tenant_invitations"("tenant_id", "created_at");

ALTER TABLE "tenant_invitations" ADD CONSTRAINT "tenant_invitations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tenant_invitations" ADD CONSTRAINT "tenant_invitations_tenant_id_invited_by_membership_id_fkey" FOREIGN KEY ("tenant_id", "invited_by_membership_id") REFERENCES "tenant_memberships"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tenant_invitations" ADD CONSTRAINT "tenant_invitations_tenant_id_revoked_by_membership_id_fkey" FOREIGN KEY ("tenant_id", "revoked_by_membership_id") REFERENCES "tenant_memberships"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Invariantes (SQL manual: Prisma no expresa CHECK ni índices parciales).
ALTER TABLE "tenant_invitations" ADD CONSTRAINT "tenant_invitations_email_lowercase_chk" CHECK ("email" = lower("email"));
ALTER TABLE "tenant_invitations" ADD CONSTRAINT "tenant_invitations_role_chk" CHECK ("role" <> 'OWNER');
ALTER TABLE "tenant_invitations" ADD CONSTRAINT "tenant_invitations_token_hash_len_chk" CHECK (octet_length("token_hash") = 32);
ALTER TABLE "tenant_invitations" ADD CONSTRAINT "tenant_invitations_expiry_after_creation_chk" CHECK ("expires_at" > "created_at");
ALTER TABLE "tenant_invitations" ADD CONSTRAINT "tenant_invitations_revoked_by_chk" CHECK (("revoked_at" IS NULL) = ("revoked_by_membership_id" IS NULL));
ALTER TABLE "tenant_invitations" ADD CONSTRAINT "tenant_invitations_single_outcome_chk" CHECK ("accepted_at" IS NULL OR "revoked_at" IS NULL);

-- Una sola invitación pendiente (ni aceptada ni anulada) por email y empresa.
CREATE UNIQUE INDEX "tenant_invitations_pending_email_key" ON "tenant_invitations"("tenant_id", "email")
  WHERE "accepted_at" IS NULL AND "revoked_at" IS NULL;

-- 2. Row-Level Security --------------------------------------------------------

GRANT SELECT, INSERT, UPDATE ON "tenant_invitations" TO ciclo_app;

-- Hash del token (hex) que la API fija al buscar una invitación por su enlace,
-- antes de conocer la empresa. Vacío o ausente → NULL → ninguna fila.
CREATE FUNCTION app_current_invitation_hash() RETURNS bytea
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT decode(NULLIF(current_setting('app.invitation_token_hash', true), ''), 'hex') $$;

ALTER TABLE "tenant_invitations" ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_invitations_isolation ON "tenant_invitations"
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

-- Quien tiene el enlace ve solo esa invitación (solo lectura).
CREATE POLICY tenant_invitations_by_token ON "tenant_invitations" FOR SELECT
  USING (token_hash = app_current_invitation_hash());

-- 3. Membresías INVITED → invitaciones -----------------------------------------
-- El modelo anterior marcaba la invitación como una membresía INVITED con un
-- usuario sin contraseña. Se convierten en invitaciones ya vencidas, con un
-- hash que no corresponde a ningún enlace: el propietario genera uno nuevo.
-- Las INVITED de propietario (no debería haber) no se pueden invitar: se borran.

INSERT INTO "tenant_invitations"
  ("id", "tenant_id", "email", "role", "token_hash", "expires_at", "invited_by_membership_id", "created_at", "updated_at")
SELECT uuidv7(), m.tenant_id, u.email, m.role,
       sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')),
       now(), owner.id, m.created_at, now()
FROM "tenant_memberships" m
JOIN "users" u ON u.id = m.user_id
CROSS JOIN LATERAL (
  SELECT o.id FROM "tenant_memberships" o
  WHERE o.tenant_id = m.tenant_id AND o.role = 'OWNER' AND o.status = 'ACTIVE'
  ORDER BY o.created_at
  LIMIT 1
) owner
WHERE m.status = 'INVITED' AND m.role <> 'OWNER' AND m.created_at < now();

DELETE FROM "tenant_memberships" WHERE "status" = 'INVITED';

-- Usuarios sin contraseña que quedaron sin empresa (eran solo invitados).
DELETE FROM "users" u
WHERE u.password_hash IS NULL
  AND NOT EXISTS (SELECT 1 FROM "tenant_memberships" m WHERE m.user_id = u.id);

-- 4. membership_status sin INVITED -----------------------------------------------

CREATE TYPE "membership_status_new" AS ENUM ('ACTIVE', 'DISABLED');
ALTER TABLE "tenant_memberships" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "tenant_memberships" ALTER COLUMN "status" TYPE "membership_status_new" USING ("status"::text::"membership_status_new");
ALTER TYPE "membership_status" RENAME TO "membership_status_old";
ALTER TYPE "membership_status_new" RENAME TO "membership_status";
DROP TYPE "membership_status_old";
ALTER TABLE "tenant_memberships" ALTER COLUMN "status" SET DEFAULT 'ACTIVE';

COMMIT;
