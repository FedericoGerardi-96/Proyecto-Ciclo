# ADR-006 — Invitaciones al personal por enlace

- **Estado:** aceptada · **Fecha:** 16/12/2026

## Contexto
El propietario necesita sumar coordinadores y técnicos a su empresa (especificación §3.1, §6.1 y pregunta abierta §18.9). Hoy no hay proveedor de email (ADR-003 lo deja pendiente) y la especificación prohíbe sumar servicios pagos sin una decisión registrada. En las empresas chicas del rubro, el personal se coordina por WhatsApp.

El modelo previo marcaba la invitación como una membresía `INVITED` con un usuario sin contraseña. Eso crea cuentas para emails que nadie confirmó: el registro de esa persona respondería `EMAIL_TAKEN` y no hay forma segura de entregarle el acceso.

## Alternativas
1. **Email con enlace** mediante un proveedor (Resend, SES…): la mejor experiencia, pero suma un servicio externo, dominio verificado y costos. Queda para cuando se resuelva el email de ADR-003.
2. **Contraseña inicial elegida por el propietario:** el propietario conoce la contraseña de otra persona. Descartada.
3. **Enlace de un solo uso que el propietario copia y comparte** (WhatsApp, mensaje, en persona). Sin proveedor y sin costo.

## Decisión
Opción 3, con una tabla propia `tenant_invitations` (la membresía nace recién al aceptar):

| Aspecto | Decisión |
| --- | --- |
| Token | 32 bytes aleatorios (base64url). En la base solo el SHA-256. El enlace se muestra **una sola vez**; si se pierde, se genera uno nuevo y el anterior deja de servir. |
| Enlace | `/invitacion#<token>`: el token va en el fragmento, así que no viaja al servidor web, ni a los logs ni al `Referer`. La web lo manda a la API en el body de un `POST`. |
| Vencimiento | 7 días. Un solo uso (`accepted_at`). El propietario puede anularla (`revoked_at`). |
| Destinatario | La invitación es para un email. Si ese email ya tiene cuenta, hay que iniciar sesión con esa cuenta (o escribir su contraseña) para aceptarla: el enlace solo nunca da acceso a una cuenta existente. Si no tiene cuenta, se crea con nombre y contraseña. |
| Roles | Coordinador o técnico. La propiedad no se transfiere por invitación. |
| Quién invita | Solo el propietario (matriz §3.2: «Configurar marca/empresa y usuarios»). |
| Duplicados | Una sola invitación pendiente por email y empresa (índice único parcial). Invitar a quien ya es miembro responde `409 ALREADY_MEMBER`. |
| Concurrencia | Aceptar es un `UPDATE … WHERE accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()`: dos aceptaciones simultáneas no crean dos membresías. |
| RLS | `tenant_invitations` tiene RLS por empresa. Antes de conocer la empresa, la búsqueda por token solo ve la fila cuyo hash coincide con `app.invitation_token_hash`, que la API fija en la transacción. |
| Rate limit | Ver y aceptar una invitación son rutas públicas con el límite estricto de autenticación. |

Además, el propietario puede **deshabilitar y reactivar** el acceso de un miembro (no a otro propietario ni a sí mismo). `TenantGuard` ya exige una membresía activa en cada request, así que el corte es inmediato.

El estado `INVITED` de las membresías desaparece: la migración convierte las que existían en invitaciones vencidas (el propietario genera un enlace nuevo) y borra los usuarios sin contraseña que quedan sin empresa.

## Consecuencias y riesgos
- **Quien tenga el enlace puede crear la cuenta con ese email**, sin probar que el email es suyo. Es el mismo nivel que el registro actual (sin verificación de email, ADR-003). Se mitiga con el vencimiento corto, el uso único, la anulación y el aviso al propietario de compartirlo solo con la persona. Cuando exista proveedor de email, el enlace puede viajar por email y la cuenta nueva quedar verificada.
- La vista previa revela si el email invitado ya tiene cuenta en Ciclo, pero solo a quien tiene el enlace.
- Las visitas abiertas de una persona deshabilitada siguen asignadas a ella; la oficina las reasigna. No hay registro de auditoría de altas y bajas de miembros más allá de las fechas de la invitación (pendiente del módulo de auditoría).
