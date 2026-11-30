# ADR-003 — Autenticación propia con sesiones opacas

- **Estado:** aceptada (implementada en el incremento 2 del Hito 1) · **Fecha:** 29/11/2026 · **Revisión:** 30/11/2026

## Contexto
Se necesita login, logout, recuperación de acceso y revocación, a costo cero y sin depender de un proveedor que imponga su modelo de usuarios/tenants.

## Alternativas
1. Proveedor gestionado (Auth0, Clerk, Supabase Auth…): menos código de seguridad, pero costo por usuario a futuro, lock-in y modelo de organizaciones propio.
2. JWT de acceso + refresh: sin estado, pero revocar requiere listas de bloqueo; tentación de guardarlo en `localStorage` (prohibido por la especificación).
3. **Sesiones opacas en servidor**: token aleatorio de 256 bits en cookie `HttpOnly`, `Secure`, `SameSite=Lax`; en la base solo se guarda su hash SHA-256.

## Decisión
Opción 3. Implementación vigente:

| Aspecto | Decisión |
| --- | --- |
| Contraseñas | Argon2id (`@node-rs/argon2`, binario precompilado sin scripts de instalación), m=19 MiB, t=2, p=1 (OWASP). Largo 10–128, sin reglas de composición (NIST 800-63B). |
| Token | 32 bytes aleatorios (base64url) en cookie; en `sessions.token_hash` solo el SHA-256 (CHECK de 32 bytes). |
| Cookie | `HttpOnly`, `SameSite=Lax`, `Path=/`, `Expires` = vencimiento absoluto. En producción `Secure` y prefijo `__Host-`. |
| Vencimiento | Absoluto 30 días; por inactividad 7 días. `last_used_at` se escribe como máximo cada 5 minutos. Las sesiones vencidas se borran al detectarlas y al iniciar sesión. |
| Fijación de sesión | Cada login emite un token nuevo y revoca el que traiga el navegador. |
| Enumeración en login | Mismo error (`INVALID_CREDENTIALS`) y verificación Argon2 contra un hash ficticio cuando el usuario no existe, para igualar tiempos. |
| Enumeración en registro | Un email existente devuelve `409 EMAIL_TAKEN`. **Compromiso aceptado** por claridad de UX; se mitiga con rate limiting. Sumar a un usuario existente a otra empresa será por invitación. |
| Rate limiting | `@nestjs/throttler`: 300 req/min por IP en general y `AUTH_RATE_LIMIT_PER_MINUTE` (10 por defecto) en login y registro. Almacenamiento en memoria: válido con **una sola instancia**. `TRUST_PROXY_HOPS` define de dónde sale la IP real. |
| CSRF | `SameSite=Lax` + `OriginGuard`: en métodos mutantes, un `Origin` presente debe estar en `CORS_ORIGINS`. |
| Autorización | `SessionAuthGuard` global, deny-by-default; las rutas abiertas se marcan con `@Public()`. |

## Pendiente (no implementado todavía)
- Recuperación de contraseña por email con token de un solo uso (requiere proveedor de email; en desarrollo, salida a consola rotulada como simulación).
- Verificación de email al registrarse.
- "Cerrar todas mis sesiones" y limpieza programada de sesiones vencidas (no depender de cron en hosting gratuito).
- Store compartido para el rate limiting si la API escala a varias instancias.

## Riesgo abierto
En la demo, frontend y API deben compartir *sitio* (mismo dominio registrable) o las cookies se bloquearán. Resolver con dominio propio (`app.` / `api.`) o proxy desde el hosting estático antes de desplegar.

## Consecuencias
Más código propio de seguridad: cubierto por tests de integración contra PostgreSQL (expiración absoluta e inactividad, revocación, fijación, enumeración, origen, rate limit, atomicidad del registro bajo concurrencia).
