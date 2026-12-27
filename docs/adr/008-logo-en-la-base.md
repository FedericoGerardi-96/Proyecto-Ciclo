# ADR-008 — El logo de cada empresa se guarda en la base

- **Estado:** propuesta (implementada) · **Fecha:** 27/12/2026

## Contexto
HU-01 pide que cada empresa tenga su logo. La especificación (§8) prevé un proveedor de objetos privado para los archivos de usuario, «confirmado antes de usar», y todavía no hay ninguno elegido. El disco del hosting gratuito no sirve: se borra en cada reinicio.

## Decisión

| Aspecto | Decisión |
| --- | --- |
| Dónde | Tabla `tenant_logos` de PostgreSQL, una fila por empresa, con la misma RLS que el resto. Es un solo archivo chico por empresa y entra en los backups de la base. |
| Versión | `tenant_settings.logo_object_key` guarda el SHA-256 de la imagen. La API lo devuelve como `logoVersion`: dice si hay logo y cuándo volver a bajarlo. |
| Formatos | PNG y JPEG, reconocidos por su contenido y no por lo que diga el cliente. Sin SVG, que puede traer scripts. |
| Límites | 512 KB y 1024 px de lado. La web achica la imagen a 512 px antes de subirla, así sirve una foto grande, y de paso le quita los datos de la cámara. |
| Acceso | `GET /tenants/current/logo` exige sesión y membresía, como cualquier otro dato. Solo el propietario lo cambia o lo quita. |
| Sin logo | Se muestran las iniciales sobre el color principal, también si la imagen no se puede bajar. |

## Alternativas
- **Proveedor de objetos ya mismo (R2 u otro):** suma una cuenta y credenciales para un archivo por empresa.
- **Imagen dentro de la respuesta de la empresa:** más simple, pero viaja en cada lectura de la marca.

## Pendiente
- Las fotos y los PDF **no** deben seguir este camino: necesitan el almacenamiento de objetos. Cuando exista, mover el logo cambia solo `LogoService`.
- El logo no se ve en el selector de empresas ni en las invitaciones: ahí siguen las iniciales y el color.
