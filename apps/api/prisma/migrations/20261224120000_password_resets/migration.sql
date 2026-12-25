-- Recuperación de contraseña por enlace de un solo uso (ADR-007).

CREATE TABLE "password_resets" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "password_resets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "password_resets_token_hash_key" ON "password_resets"("token_hash");
CREATE INDEX "password_resets_user_id_idx" ON "password_resets"("user_id");

ALTER TABLE "password_resets" ADD CONSTRAINT "password_resets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Invariantes (SQL manual: Prisma no expresa CHECK).
ALTER TABLE "password_resets" ADD CONSTRAINT "password_resets_token_hash_len_chk" CHECK (octet_length("token_hash") = 32);
ALTER TABLE "password_resets" ADD CONSTRAINT "password_resets_expiry_after_creation_chk" CHECK ("expires_at" > "created_at");

-- Identidad, como "sessions": sin RLS, porque se busca por hash antes de
-- conocer usuario o empresa. Sin UPDATE: un enlace se crea o se borra.
GRANT SELECT, INSERT, DELETE ON "password_resets" TO ciclo_app;
