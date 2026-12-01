-- ADR-004, capa 3: Row-Level Security como segunda barrera de aislamiento.
--
-- Modelo de roles:
-- - El rol que corre las migraciones es dueño de las tablas (y por eso no
--   está sujeto a RLS). Nunca lo usa la API.
-- - `ciclo_app` (sin login) agrupa los permisos de la API: solo DML explícito
--   por tabla, sin superusuario ni BYPASSRLS y sin ser dueño de nada.
-- - La API se conecta con un rol LOGIN propio de cada entorno, miembro de
--   `ciclo_app` (en desarrollo y tests lo crea `scripts/db-roles.ts`).
--
-- Contexto: la API fija `app.tenant_id` y/o `app.user_id` con
-- `set_config(..., true)` al empezar cada transacción (ver
-- src/prisma/scoped-db.ts). Al ser local a la transacción, nunca queda pegado
-- a una conexión del pool. Sin contexto, las políticas no devuelven filas.

-- 1. Rol de la API -----------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ciclo_app') THEN
    CREATE ROLE ciclo_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO ciclo_app;

-- Identidad (sin RLS: el login busca por email y la sesión por hash, antes de
-- conocer usuario o empresa). Protegidas por la capa de aplicación.
GRANT SELECT, INSERT, UPDATE, DELETE ON "users", "sessions" TO ciclo_app;

-- Datos de empresa (con RLS). La API no borra empresas: sin DELETE.
GRANT SELECT, INSERT, UPDATE ON "tenants" TO ciclo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "tenant_settings", "tenant_memberships" TO ciclo_app;

-- 2. Contexto de la transacción ----------------------------------------------

-- Valor vacío o ausente → NULL → ninguna política coincide (falla cerrado).
CREATE FUNCTION app_current_tenant_id() RETURNS uuid
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid $$;

CREATE FUNCTION app_current_user_id() RETURNS uuid
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;

-- 3. Políticas -----------------------------------------------------------------

-- tenants: visible la empresa activa y las empresas donde el usuario tiene
-- membresía (las necesitan /me y la resolución del header X-Tenant).
ALTER TABLE "tenants" ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenants_select ON "tenants" FOR SELECT
  USING (
    id = app_current_tenant_id()
    OR EXISTS (
      SELECT 1 FROM "tenant_memberships" m
      WHERE m.tenant_id = "tenants".id AND m.user_id = app_current_user_id()
    )
  );

-- El alta (registro) fija primero el id de la empresa nueva como contexto.
CREATE POLICY tenants_insert ON "tenants" FOR INSERT
  WITH CHECK (id = app_current_tenant_id());

CREATE POLICY tenants_update ON "tenants" FOR UPDATE
  USING (id = app_current_tenant_id())
  WITH CHECK (id = app_current_tenant_id());

-- tenant_settings: solo la empresa activa.
ALTER TABLE "tenant_settings" ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_settings_isolation ON "tenant_settings"
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

-- tenant_memberships: se leen las de la empresa activa y las propias del
-- usuario (en cualquier empresa); solo se escriben las de la empresa activa.
-- Esta política no consulta "tenants", así que no hay recursión.
ALTER TABLE "tenant_memberships" ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_memberships_select ON "tenant_memberships" FOR SELECT
  USING (tenant_id = app_current_tenant_id() OR user_id = app_current_user_id());

CREATE POLICY tenant_memberships_insert ON "tenant_memberships" FOR INSERT
  WITH CHECK (tenant_id = app_current_tenant_id());

CREATE POLICY tenant_memberships_update ON "tenant_memberships" FOR UPDATE
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

CREATE POLICY tenant_memberships_delete ON "tenant_memberships" FOR DELETE
  USING (tenant_id = app_current_tenant_id());
