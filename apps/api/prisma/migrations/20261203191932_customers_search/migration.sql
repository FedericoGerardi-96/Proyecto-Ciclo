-- Búsqueda de clientes, sedes y equipos (Hito 2, incremento 2).
--
-- Cada tabla tiene una columna GENERADA `search_text` con sus textos buscables
-- normalizados (minúsculas y sin acentos), y un índice trigram para buscar
-- "contiene" sin recorrer la tabla. La API normaliza el término de la misma
-- forma (src/common/search.ts): "benitez" encuentra "Benítez".

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Normalización usada por las columnas generadas: debe ser IMMUTABLE.
-- Cubre los acentos y diéresis del español (y los más comunes de otros
-- idiomas); la ñ se busca como n. Mantener alineada con normalizeSearch().
-- (concat_ws no es IMMUTABLE: las columnas concatenan con || y coalesce.)
CREATE FUNCTION app_search_normalize(value text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  RETURN translate(lower(value), 'áàâäãåéèêëíìîïóòôöõúùûüñçý', 'aaaaaaeeeeiiiiooooouuuuncy');

ALTER TABLE "customers" ADD COLUMN "search_text" TEXT GENERATED ALWAYS AS (
  app_search_normalize(coalesce("display_name", '') || ' ' || coalesce("contact_name", '') || ' ' || coalesce("contact_phone", '') || ' ' || coalesce("contact_email", ''))
) STORED;

ALTER TABLE "customer_sites" ADD COLUMN "search_text" TEXT GENERATED ALWAYS AS (
  app_search_normalize(coalesce("name", '') || ' ' || coalesce("street_address", '') || ' ' || coalesce("address_details", '') || ' ' || coalesce("locality", '') || ' ' || coalesce("province", '') || ' ' || coalesce("postal_code", ''))
) STORED;

ALTER TABLE "equipment" ADD COLUMN "search_text" TEXT GENERATED ALWAYS AS (
  app_search_normalize(coalesce("brand", '') || ' ' || coalesce("model", '') || ' ' || coalesce("serial_number", '') || ' ' || coalesce("location", ''))
) STORED;

-- Búsqueda "contiene" (ILIKE/LIKE '%término%').
CREATE INDEX "customers_search_text_idx" ON "customers" USING GIN ("search_text" gin_trgm_ops);
CREATE INDEX "customer_sites_search_text_idx" ON "customer_sites" USING GIN ("search_text" gin_trgm_ops);
CREATE INDEX "equipment_search_text_idx" ON "equipment" USING GIN ("search_text" gin_trgm_ops);

-- Orden de los listados paginados.
CREATE INDEX "customers_tenant_id_display_name_idx" ON "customers"("tenant_id", "display_name");
CREATE INDEX "equipment_tenant_id_created_at_idx" ON "equipment"("tenant_id", "created_at");
