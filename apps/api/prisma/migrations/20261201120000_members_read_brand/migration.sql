-- Un miembro puede leer la marca (color, contacto) de las empresas a las que
-- pertenece, aunque no sea la empresa activa: el selector de empresa muestra
-- cada una con su color. La escritura sigue limitada a la empresa activa.
CREATE POLICY tenant_settings_member_select ON "tenant_settings" FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM "tenant_memberships" m
      WHERE m.tenant_id = "tenant_settings".tenant_id AND m.user_id = app_current_user_id()
    )
  );
