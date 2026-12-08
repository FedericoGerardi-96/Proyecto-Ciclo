# Hito 2 — Clientes, sedes y equipos: plan

> Estado: **cerrado** (08/12/2026) · Siguiente: [Hito 3](hito-3-ordenes-y-tecnicos.md)
> Entregable del hito (especificación §16): crear y consultar un equipo correctamente asociado a cliente y sede.
> Historia principal: HU-02 «Registrar un equipo» (§17). Flujo: §5.2.

## 1. Objetivo del usuario

El coordinador (o el propietario) registra a sus clientes, los domicilios o sedes donde trabaja y los equipos instalados en cada sede, para encontrar rápido el equipo y su historial cuando el cliente vuelve a llamar.

## 2. Reglas de negocio

- Un cliente es una **persona** o un **negocio**, con datos mínimos y un contacto.
- Un cliente tiene una o varias sedes; una sede tiene cero o más equipos.
- Del equipo solo el **tipo** es obligatorio. Marca, modelo, número de serie, capacidad, ubicación física y observaciones son opcionales: se debe poder registrar un equipo viejo con datos incompletos.
- El número de serie **no es único**: puede faltar o repetirse (entre marcas o por errores de carga).
- Cliente, sede y equipo pertenecen siempre a la misma empresa.
- Historial del equipo: en este hito existe y está vacío; lo llenan las órdenes del Hito 3.

## 3. Permisos (§3.2)

| Operación | Propietario | Coordinador | Técnico |
| --- | :---: | :---: | :---: |
| Consultar clientes, sedes y equipos | Sí | Sí | **No por ahora** |
| Crear y editar clientes, sedes y equipos | Sí | Sí | No |

**Supuesto:** la especificación da al técnico acceso «solo a lo necesario para órdenes asignadas». Como las órdenes llegan en el Hito 3, en este hito el técnico no ve clientes ni equipos; el acceso se abre junto con las órdenes, filtrado por asignación.

## 4. Modelo de datos

```text
customers       (id, tenant_id, type, display_name, contact_name?, contact_phone?, contact_email?, notes?, timestamps)
customer_sites  (id, tenant_id, customer_id, name?, street_address, address_details?, locality,
                 province?, postal_code?, access_notes?, timestamps)
equipment       (id, tenant_id, customer_site_id, type, brand?, model?, serial_number?,
                 capacity_value?, capacity_unit?, location?, notes?, timestamps)
```

- **Aislamiento (ADR-004):** cada tabla lleva `tenant_id`, `UNIQUE (tenant_id, id)` y **FK compuestas** `(tenant_id, customer_id)` y `(tenant_id, customer_site_id)`: la base rechaza una sede colgada de un cliente de otra empresa, aunque la API tuviera un error. RLS con la misma política que el resto (`tenant_id = app_current_tenant_id()`).
- **Borrado:** las FK son `RESTRICT`. No se borra un cliente con sedes ni una sede con equipos; cuando existan órdenes, tampoco un equipo con historial.
- **Tipo de equipo:** enum con categorías generales del rubro más `OTHER`. **Supuesto a validar en el Hito 0:** la lista se amplía con una migración si las empresas usan otras categorías.
- **Capacidad:** valor numérico + unidad (`FRIGORIAS_H`, `BTU_H`, `KW`, `TR`), ambos presentes o ambos nulos. En Argentina conviven frigorías y BTU; no se convierte entre unidades para no inventar equivalencias de placa.
- **Dirección:** se piden calle y número + localidad (lo mínimo para que el técnico llegue); el resto es opcional. Sin geolocalización en este hito.
- Textos libres con límite de longitud y sin valores en blanco (CHECK en SQL).
- Búsqueda: columna generada `search_text` normalizada e índice trigram por tabla (incremento 2).

## 5. Incrementos

1. ✅ **Modelo de datos** (02/12/2026): migración `customers_sites_equipment` con tablas, FK compuestas, CHECK, RLS y permisos del rol de la API. 15 tests de integridad y aislamiento (`customers-model.int-spec.ts`) y un test general que exige RLS en toda tabla con `tenant_id` (verificado desactivando RLS en `equipment`: falla). Datos demo de clientes, sedes y equipos (SIMULACIÓN).
2. ✅ **API** (03/12/2026): `/customers` (listado, alta con primera sede opcional, ficha con sedes, edición), `/customers/:id/sites`, `/sites/:id` y `/equipment` (listado con filtros por sede, cliente y tipo; alta; ficha; edición y cambio de sede). Listados paginados (20 por defecto, máximo 100) con total. 19 tests de integración (`customers-api.int-spec.ts`): criterio de aceptación, validaciones, búsqueda, permisos por rol y aislamiento entre empresas. Documentado en OpenAPI.
   - **Búsqueda:** migración `customers_search`. Cada tabla tiene una columna generada `search_text` (minúsculas y sin acentos, con `app_search_normalize()`) con índice trigram (`pg_trgm`). Cada palabra buscada debe aparecer en el registro o en su sede o cliente: "avellaneda espiga", "benitez". Los comodines `%` y `_` se buscan literalmente.
   - **Sin borrado** en este hito: un error de carga se corrige editando o moviendo el equipo de sede. El borrado (o archivo) se define con las órdenes del Hito 3, porque un equipo con historial no se borra.
3. ✅ **Navegación interna de la web** (04/12/2026): menú por rol según el diseño «Ciclo · Etapa 1» (barra lateral en escritorio; barra inferior con «Más» en celular), inicio por rol, cuenta, y lo pendiente del Hito 1: registro de empresa (`/registro`, con identificador sugerido a partir del nombre y alternativas si está tomado), configuración de marca (vista previa y control de contraste) y miembros (solo lectura).
   - **Permisos en la web:** cada sección declara sus roles en `data.roles`; si alguien entra por link directo a una sección que su rol no ve, el shell muestra «No tenés permiso». La API valida igual en cada request.
   - **Contraste con cualquier color:** además de `--brand` y `--brand-contrast`, la web calcula `--brand-ink` (el color de marca oscurecido lo justo para 4.5:1 sobre el fondo suave de marca) y lo usa para texto y enlaces. Así un color claro, que la API acepta, no deja ilegible el menú.
   - `registro` pasa a ser un slug reservado en la API (la ruta fija de la web taparía a esa empresa).
4. ✅ **Pantallas de clientes y equipos** (04/12/2026), según el diseño «Ciclo · Gestión»: listados de clientes y de equipos con búsqueda (el texto, el filtro de tipo y la página quedan en la URL), ficha de cliente con sus sedes y equipos, ficha de sede (cómo llegar, copiar dirección, indicaciones de acceso), ficha de equipo con historial vacío, y altas/ediciones de cliente (con primera sede opcional), sede y equipo (con cambio de sede y «Guardar y cargar otro»). Tabla en pantallas anchas y tarjetas en celular y tablet. 21 tests unitarios nuevos.
   - **Localidades en el listado de clientes:** `GET /customers` suma `localities` (las localidades de sus sedes, sin repetir y en orden de alta) para mostrar dónde está cada cliente sin abrir la ficha.
   - **Avisos de confirmación:** «Cliente creado.», «Equipo agregado a la sede.», etc. aparecen arriba de la pantalla a la que se vuelve después de guardar (`FlashService`).
   - **Equipos de un cliente:** la ficha los pide con `GET /equipment?customerId=&pageSize=100` y los agrupa por sede. **Límite conocido:** las fichas de cliente y de sede muestran hasta 100 equipos (el contador de cada sede sí es exacto); para más, se usa el listado de Equipos con búsqueda. Alcanza para las empresas objetivo; se pagina si aparece un caso real.

## 6. Criterios de aceptación del hito

- Un coordinador crea un cliente, una sede y un equipo sin número de serie, y lo encuentra buscando por cliente, sede o equipo.
- Un equipo nunca queda asociado a una sede de otra empresa (probado en la base y en la API).
- Un técnico no accede a clientes ni equipos; ninguna persona ve datos de otra empresa.
- Listados paginados; pantallas usables en celular.

**Verificación al cierre (08/12/2026):**

- ✅ Alta de cliente, sede y equipo sin número de serie y búsqueda por cliente, sede o equipo: probado a mano con la demo (escritorio y celular) y en `customers-api.int-spec.ts`.
- ✅ Equipo en sede de otra empresa: rechazado por FK compuestas (`customers-model.int-spec.ts`) y por la API (`customers-api.int-spec.ts`).
- ✅ Técnico sin acceso: la API responde 403 y la web no muestra Clientes ni Equipos (`tenant-shell.page.spec.ts`).
- ✅ Listados paginados de 20; tarjetas en celular y tablet, tabla desde 1280 px.

## 7. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Categorías de equipo que no coinciden con el rubro real | Enum chico con `OTHER`; revisar con empresas en el Hito 0. |
| Búsqueda lenta o sin acentos ("Benitez" vs "Benítez") | Diseñar índices y normalización con las consultas reales del incremento 2. |
| Datos personales de clientes finales | Solo los datos mínimos; nada en logs; aislamiento por empresa en tres capas. |
