# Invitaciones al personal: plan

> Estado: **hecho** (16/12/2026) · Última revisión: 16/12/2026 · Anterior: [Hito 3](hito-3-ordenes-y-tecnicos.md)
> Incremento aparte entre el Hito 3 y el Hito 4 (decisión 6 del plan del Hito 3). Decisión técnica: [ADR-006](../adr/006-invitaciones-por-enlace.md).
> Especificación: §3.1 y §3.2 (el propietario invita al personal), §6.1 («Técnicos: listado, invitaciones, permisos»), §13.2 (enlaces con token seguro, expiración y revocación), §18.9.

## 1. Objetivo del usuario

- **Propietario:** suma a su coordinador o a un técnico sin pasarle una contraseña. Escribe el email, elige el rol, copia el enlace y lo manda por WhatsApp. Ve quién no aceptó todavía, genera un enlace nuevo si se perdió y anula invitaciones. Si alguien deja la empresa, le corta el acceso.
- **Persona invitada:** abre el enlace en el celular, ve de qué empresa es y con qué rol, pone su nombre y una contraseña y entra. Si ya usa Ciclo con ese email, solo confirma con su contraseña.
- **Coordinador:** ve la lista de miembros y las invitaciones pendientes, sin poder cambiarlas.

## 2. Reglas de negocio

- Solo el propietario invita, anula, regenera enlaces y deshabilita o reactiva miembros.
- Roles invitables: coordinador y técnico.
- Una invitación es para un email (normalizado en minúsculas), vence a los 7 días y sirve una sola vez.
- Una sola invitación pendiente por email en cada empresa; invitar a un miembro existente (activo o deshabilitado) responde `409 ALREADY_MEMBER`.
- El enlace se ve una vez, al crearlo o al regenerarlo. Regenerar invalida el anterior y renueva el vencimiento.
- Aceptar:
  - Sin cuenta con ese email → nombre y contraseña (mismas reglas que el registro) → se crea el usuario, la membresía activa y la sesión.
  - Con cuenta y con la sesión de esa cuenta → un botón.
  - Con cuenta y sin esa sesión → su contraseña (mismo error y tiempos que el login).
  - Empresa suspendida, invitación vencida, anulada o usada → no se acepta y se explica qué hacer.
- Deshabilitar: no aplica a propietarios ni a uno mismo. La persona deja de entrar a esa empresa en el próximo request; sus visitas abiertas siguen asignadas (la oficina las reasigna). Reactivar le devuelve el acceso con el mismo rol.

## 3. Datos

```
tenant_invitations (id, tenant_id, email, role, token_hash, expires_at,
                    invited_by_membership_id, accepted_at?, revoked_at?,
                    revoked_by_membership_id?, created_at, updated_at)
```

- `role` con CHECK `<> 'OWNER'`; `token_hash` de 32 bytes y único; email en minúsculas (CHECK).
- Índice único parcial `(tenant_id, email) WHERE accepted_at IS NULL AND revoked_at IS NULL`.
- FK compuestas `(tenant_id, invited_by_membership_id)` y `(tenant_id, revoked_by_membership_id)`.
- RLS: política por empresa y una de solo lectura por `token_hash = app_current_invitation_hash()`.
- `membership_status` pierde `INVITED` (ver ADR-006).

## 4. API

| Método y ruta | Quién | Qué hace |
| --- | --- | --- |
| `GET /tenants/current/invitations` | Propietario, coordinador | Pendientes (incluye vencidas, marcadas) |
| `POST /tenants/current/invitations` | Propietario | Crea; devuelve la invitación y el token |
| `POST /tenants/current/invitations/:id/link` | Propietario | Token nuevo y vencimiento renovado |
| `DELETE /tenants/current/invitations/:id` | Propietario | Anula (204) |
| `PATCH /tenants/current/members/:id` | Propietario | `{ status: ACTIVE \| DISABLED }` |
| `POST /invitations/preview` | Pública, rate limit | Empresa, rol, email, quién invita, vencimiento, si el email tiene cuenta y si la sesión actual es la de ese email |
| `POST /invitations/accept` | Pública, rate limit | Acepta, crea la sesión (cookie) y devuelve `/me` |

Errores: `INVITATION_NOT_FOUND` (404), `INVITATION_EXPIRED`, `INVITATION_REVOKED`, `INVITATION_ACCEPTED` (410), `ALREADY_MEMBER`, `INVITATION_PENDING` (409), `INVALID_CREDENTIALS` (401), `TENANT_SUSPENDED` (403), `CANNOT_CHANGE_MEMBER` (403).

## 5. Pantallas

No hay diseño de Claude Design para este incremento: se arma con los componentes y patrones existentes (hojas de diálogo de la visita, estados de carga y error, chips de estado).

- **Miembros** (`/:slug/miembros`):
  - Botón «Invitar persona» (solo propietario).
  - Sección «Invitaciones pendientes» con email, rol, vencimiento y acciones «Enlace nuevo» y «Anular».
  - En cada miembro (propietario): «Quitar acceso» o «Devolver acceso», con confirmación.
- **Hoja «Invitar persona»:** email y rol (radios con una línea de qué puede hacer cada uno). Al crearla, pasa a «Enlace listo»: el enlace, «Copiar enlace», «Compartir» (si el celular lo permite), el vencimiento y el aviso de mandarlo solo a esa persona.
- **Aceptar invitación** (`/invitacion#token`, fuera de la empresa, mobile-first): marca de la empresa, quién invita y con qué rol, y el formulario del caso que corresponda. Estados: cargando, enlace inválido o vencido (pedir uno nuevo), sesión de otra cuenta (cerrar sesión y seguir), empresa suspendida.

## 6. Pruebas

- Unitarias: servicio de invitaciones (reglas de estado), páginas web.
- Integración (PostgreSQL real): crear, duplicado, miembro existente, regenerar invalida el anterior, anular, vencida, aceptar en sus tres casos, aceptación concurrente, contraseña incorrecta, permisos por rol, **aislamiento** (el propietario de otra empresa no ve ni anula invitaciones ajenas; el token no expone otras filas con RLS), deshabilitar corta el acceso.
- Playwright: el propietario invita a un técnico, la persona acepta en el celular y ve «Mis visitas»; accesibilidad de las pantallas nuevas.

## 7. Resultado

- API: módulo `invitations` (`apps/api/src/modules/invitations/`), `PATCH /tenants/current/members/:id` y migración `20261216120000_staff_invitations` (tabla, RLS, conversión de las membresías `INVITED` y enum sin ese valor).
- Web: Miembros con «Invitar persona», invitaciones pendientes y quitar o devolver el acceso; página pública `/invitacion#token`.
- Demo: Martín (Frío Norte) es una invitación pendiente sin cuenta; `pnpm db:seed` imprime su enlace.
- Pendiente, fuera de este incremento: mandar el enlace por email (cuando haya proveedor, ADR-003), cambiar el rol de un miembro, transferir la propiedad y registrar en auditoría las altas y bajas.
