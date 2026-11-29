# ADR-003 — Autenticación propia con sesiones opacas

- **Estado:** propuesta · **Fecha:** 29/11/2026

## Contexto
Se necesita login, logout, recuperación de acceso y revocación, a costo cero y sin depender de un proveedor que imponga su modelo de usuarios/tenants.

## Alternativas
1. Proveedor gestionado (Auth0, Clerk, Supabase Auth…): menos código de seguridad, pero costo por usuario a futuro, lock-in y modelo de organizaciones propio.
2. JWT de acceso + refresh: sin estado, pero revocar requiere listas de bloqueo; tentación de guardarlo en `localStorage` (prohibido por la especificación).
3. **Sesiones opacas en servidor**: token aleatorio de 256 bits en cookie `HttpOnly`, `Secure`, `SameSite=Lax`; en la base solo se guarda su hash SHA-256.

## Decisión
Opción 3, con:
- Contraseñas con **Argon2id**.
- Tabla `sessions` (usuario, hash del token, expiración, último uso, IP/UA resumidos); logout y "cerrar todas las sesiones" = borrar filas.
- Rate limiting en login, registro y recuperación.
- Protección CSRF: `SameSite=Lax` + verificación de `Origin` en métodos mutantes.
- Recuperación por email con token de un solo uso y expiración corta. En desarrollo el email se imprime en consola, rotulado como simulación.

## Riesgo abierto
En la demo, frontend y API deben compartir *sitio* (mismo dominio registrable) o las cookies se bloquearán. Resolver con dominio propio (`app.` / `api.`) o proxy desde el hosting estático antes de desplegar.

## Consecuencias
Más código propio de seguridad: exige tests de expiración, revocación, fuerza bruta y fijación de sesión.
