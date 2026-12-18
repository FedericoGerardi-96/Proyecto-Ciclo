# Hito 3 — Órdenes y técnicos: plan

> Estado: **cerrado** (16/12/2026) · Última revisión: 16/12/2026 · Anterior: [Hito 2](hito-2-clientes-sedes-equipos.md) · Siguiente: [Hito 4](hito-4-mantenimiento-y-dashboard.md)
> Entregable del hito (especificación §16): flujo vertical completo, desde la orden hasta la intervención cerrada.
> Historias: HU-03 «Trabajo móvil» y HU-05 «Aislamiento» (§17). Flujos: §5.3 y §5.4. Criterios: §15.3.

## 1. Objetivo del usuario

- **Coordinador o propietario:** carga una orden para un equipo (o una sede, si todavía no se sabe qué equipo es), la agenda en una ventana horaria y se la asigna a un técnico. Sigue su estado y su historial.
- **Técnico, desde el celular:** ve solo sus visitas (Hoy / Próximas / Historial), con dirección, teléfono y qué hay que hacer. Inicia el trabajo, completa el checklist, anota lo que hizo y los materiales, y la finaliza o la pausa con motivo, sin volver a la oficina.
- **Resultado:** la intervención queda en el historial del equipo, que en el Hito 2 estaba vacío.

## 2. Reglas de negocio

- Una orden pertenece a **una sede** y, opcionalmente, a **un equipo de esa sede**. Sin equipo = «equipo por identificar» (visita exploratoria); el técnico puede vincularlo al cerrar.
- **Número de orden correlativo por empresa** (`#0001`, `#0002`…): sirve para hablar por teléfono. No es el ID.
- Tipo de servicio (enum chico + `OTHER`): instalación, mantenimiento preventivo, reparación, revisión/diagnóstico, otro. Prioridad: baja, normal, alta, urgente.
- Ventana horaria: fecha + hora desde/hasta opcionales, en la zona horaria de la empresa.
- Un técnico asignado (membresía activa de la empresa con rol técnico; el propietario y el coordinador también pueden quedar asignados, porque en empresas chicas el dueño sale a la calle).
- **Estados (§5.4)** con máquina de estados en el dominio, nunca un `UPDATE` de string libre:

  | Desde | Hacia | Quién | Requisitos |
  | --- | --- | --- | --- |
  | `DRAFT` | `SCHEDULED` | Coordinación | Fecha y técnico |
  | `SCHEDULED` | `IN_PROGRESS` | Técnico asignado o coordinación | — |
  | `SCHEDULED` | `DRAFT` | Coordinación | (desagendar) |
  | `IN_PROGRESS` | `ON_HOLD` | Técnico asignado o coordinación | Motivo |
  | `IN_PROGRESS` | `WAITING_APPROVAL` | Técnico asignado o coordinación | Detalle del trabajo adicional |
  | `ON_HOLD` / `WAITING_APPROVAL` | `SCHEDULED` o `IN_PROGRESS` | Coordinación (y el técnico si retoma `ON_HOLD`) | — |
  | `IN_PROGRESS` | `COMPLETED` | Técnico asignado o coordinación | Checklist obligatorio completo y resultado escrito |
  | cualquiera menos `COMPLETED`/`CANCELLED` | `CANCELLED` | Coordinación | Motivo |

- Cada transición queda registrada con quién, cuándo, desde/hacia y motivo (`work_order_events`). El historial no se edita.
- **Concurrencia:** cada orden tiene `version`; una transición o edición con versión vieja responde 409 (dos personas no pueden cerrar y cancelar la misma orden a la vez, §15.2.8).
- Una orden `COMPLETED` o `CANCELLED` no se edita. Corregir un cierre accidental queda para después (decisión 4).

## 3. Permisos (§3.2)

| Operación | Propietario | Coordinador | Técnico |
| --- | :---: | :---: | :---: |
| Crear, editar, agendar, asignar, cancelar órdenes | Sí | Sí | No |
| Ver órdenes | Todas | Todas | **Solo las asignadas** |
| Iniciar, checklist, notas, materiales, pausar, finalizar | Sí | Sí | Solo en las asignadas |
| Ver cliente, sede y equipo | Sí | Sí | **Solo los de sus órdenes**, y solo lo necesario: nombre, teléfono, dirección, indicaciones de acceso, datos e historial del equipo |

Autorización por rol + empresa + **relación con la orden** (asignación) + **estado** de la orden. Si se reasigna, el técnico anterior deja de verla (salvo en su historial, decisión 5).

## 4. Modelo de datos (propuesta)

```text
work_orders            (id, tenant_id, number, customer_site_id, equipment_id?, service_type, priority, status,
                        description, scheduled_date?, window_start?, window_end?, assigned_membership_id?,
                        result_summary?, materials?, completed_at?, version, created_by, timestamps)
work_order_checklist   (id, tenant_id, work_order_id, position, label, required, done, note?, done_by?, done_at?)
work_order_events      (id, tenant_id, work_order_id, kind, from_status?, to_status?, reason?, actor_membership_id, created_at)
tenant_counters        (tenant_id, name, value)   -- número correlativo, incrementado en la misma transacción
```

- **Aislamiento (ADR-004):** `tenant_id` + FK compuestas `(tenant_id, customer_site_id)`, `(tenant_id, equipment_id)`, `(tenant_id, assigned_membership_id)`. El equipo debe ser de la misma sede: FK compuesta `(tenant_id, customer_site_id, equipment_id)` contra `equipment` (requiere `UNIQUE (tenant_id, customer_site_id, id)` en `equipment`). RLS igual que el resto.
- **Un equipo por orden** (simplificación documentada, §18.3). El modelo admite pasar a `work_order_equipment` (N equipos) sin romper el historial.
- **Checklist:** plantilla fija por tipo de servicio, en código, copiada a la orden al crearla (así cambiar la plantilla no altera órdenes viejas). Configurable por empresa más adelante.
- **Materiales:** texto estructurado simple (líneas «cantidad · descripción»), sin stock ni precios.
- **Fotos:** fuera de este hito (falta decidir almacenamiento, §18.8).
- `UNIQUE (tenant_id, number)`; CHECK de ventana horaria (`window_end > window_start`) y de motivos no vacíos.

## 5. Incrementos

1. ✅ **Modelo y dominio** (08/12/2026): migración `work_orders` (órdenes, checklist, eventos y `tenant_counters`) con FK compuestas, CHECK por estado (agenda fuera de borrador, inicio, cierre con resultado, ventana horaria), RLS y permisos. Máquina de estados como función pura (`work-orders/domain/work-order-status.ts`) con tests de los 49 pares de estados por actor, plantillas de checklist por tipo de servicio y número correlativo por empresa. Datos demo: 9 órdenes en ClimaSur y 2 en Frío Norte, en todos los estados, fechadas desde el día en que se corre el seed. 18 tests de integración (`work-orders-model.int-spec.ts`).
   - **Historial inmutable:** la API solo tiene `SELECT` e `INSERT` sobre `work_order_events`; no puede editar ni borrar eventos.
   - **Equipo movido de sede:** sus órdenes lo acompañan (`ON UPDATE CASCADE` en la FK compuesta), así el historial del equipo queda en un solo lugar.
   - **Checklist completo al finalizar:** lo valida el dominio (no un CHECK, porque depende de otra tabla).
   - **Frío Norte** no tiene técnicos activos en la demo (Martín está invitado): sus órdenes las hace el dueño, Bruno.
2. ✅ **API de órdenes (coordinación)** (12/12/2026): módulo `work-orders`, solo para propietario y coordinador. 49 tests de integración nuevos (`work-orders-api.int-spec.ts` y uno en `work-orders-model.int-spec.ts`): permisos, aislamiento, concurrencia, filtros y reglas de cada cambio.
   - `GET /work-orders`: filtros por estado (uno o varios), técnico, rango de días, cliente, sede, equipo y atrasadas; búsqueda por número (`#42` exacto), cliente, teléfono o dirección; orden por número o por agenda.
   - `POST /work-orders` y `PUT /work-orders/:id/schedule`: **con fecha y técnico queda agendada; si falta alguno, sin agendar.** Agendar, reprogramar y reasignar son una sola operación. Una orden en curso no se reasigna: primero se pausa.
   - `PATCH /work-orders/:id`: datos del trabajo. La sede y el tipo de servicio solo cambian antes de empezar (el checklist se renueva con el servicio); al cambiar de sede, el equipo queda por identificar.
   - `POST /work-orders/:id/transitions`: el resto de los estados. Quitar de la agenda libera el día y al técnico.
   - `GET /equipment/:id/history`: órdenes del equipo, las más nuevas primero.
   - **Concurrencia:** cada cambio bloquea la orden y compara `version`; si otra persona la cambió, responde 409 `WORK_ORDER_CHANGED`.
   - **Historial con antes y después:** `work_order_events.changes` guarda una copia de la agenda, el técnico o el equipo. Los cambios de descripción, prioridad, sede o servicio no generan evento.
   - **Atrasada** no es un estado: es una orden agendada para un día que ya pasó, según la zona horaria de la empresa.
   - La ficha devuelve `allowedTransitions` para que la interfaz muestre solo los pasos posibles.
   - El aviso de visitas superpuestas lo arma la interfaz con el listado filtrado por técnico y día.
3. ✅ **API del técnico** (13/12/2026): rutas propias en `/my-visits` para cualquier rol, solo con las visitas asignadas a quien consulta (en una empresa chica el dueño también sale a la calle). 15 tests de integración nuevos (`visits-api.int-spec.ts`) y el cierre de la oficina ahora probado por API.
   - `GET /my-visits`: visitas abiertas por día y horario, con el día de hoy de la empresa; la app arma Hoy, Pendientes de días anteriores y Próximas. `GET /my-visits/history`: finalizadas y canceladas.
   - `GET /my-visits/:id`: cómo llegar (dirección, indicaciones, contacto y teléfono), qué hacer, el equipo con sus últimas 5 intervenciones finalizadas, los pasos y lo cargado. **Sin** email ni notas del cliente, sin ids para navegar sus datos y sin el historial interno de la orden.
   - Trabajo: `PUT …/checklist/:itemId` (marcar, desmarcar, nota) y `PUT …/report` (resultado y materiales). También para la oficina en `/work-orders/:id/…`. **Idempotentes y sin versión:** guardar un paso no hace fallar la próxima decisión, y reintentar por mala conexión deja todo igual (no cambia quién ni cuándo marcó). Solo con la visita empezada y abierta (`WORK_NOT_STARTED`, `WORK_ORDER_CLOSED`); en pausa se puede seguir anotando.
   - **Materiales** como lista `{ quantity, description }` (cambia también en las respuestas de la oficina); en la base siguen como una línea por material.
   - Estados: empezar, pausar y retomar, pedir aprobación y finalizar. Cancelar, quitar de la agenda o retomar una espera de aprobación es de la oficina (403 `TRANSITION_NOT_ALLOWED`).
   - **Equipo por identificar:** `GET …/site-equipment` lista los equipos de esa sede y `PUT …/equipment` vincula uno, solo si la orden no tenía (no pisa la elección de la oficina, 409 `WORK_ORDER_HAS_EQUIPMENT`). Queda en el historial de la orden.
   - **Aislamiento:** una visita de otra persona, reasignada, en borrador o de otra empresa responde 404, igual que una inexistente. La reasignada tampoco aparece en el historial de quien la tenía (decisión 5).
   - **Pendiente para la interfaz:** el diseño muestra «Carlos Gómez se la pasó a Lucía Benítez» cuando reasignan una visita abierta. La API responde 404 sin decir a quién (no revela datos de una orden que ya no es suya); la pantalla puede decir «Esta visita ya no es tuya» sin nombres. Crear un equipo nuevo desde la visita queda fuera.
4. ✅ **Pantallas de coordinación** (14/12/2026), según el diseño `Ordenes.dc.html`: sección **Órdenes** en el menú (propietario y coordinador), con listado, agenda, alta, edición y ficha. 23 tests unitarios nuevos y el flujo completo probado a mano en el navegador con la demo (crear y agendar, reasignar, empezar, pausar, retomar y finalizar).
   - **Listado** (`/ordenes`): búsqueda (`#42` exacto), filtros por estado (incluye «Abiertas» y «Atrasadas»), técnico y fecha de visita, todos en la URL. **Sin** los filtros «Necesitan atención» y «Sin asignar» del diseño: la API no los puede expresar en un solo pedido. «Necesitan atención» está en el inicio.
   - **Agenda** (`/ordenes/agenda?dia=`): una columna por técnico (y por quien tenga visitas ese día), con avisos de superposición y de horas libres; «Nueva orden» desde cada columna llega con técnico y día elegidos.
   - **Alta** desde cero, desde una sede (`?sede=`) o desde un equipo (`?equipo=`): avisa si el equipo ya tiene una orden abierta (no bloquea), muestra los pasos que va a seguir el técnico y la carga de cada técnico ese día. **Los pasos de la vista previa son una copia de las plantillas de la API**: si cambian allá, hay que cambiarlos acá.
   - **Ficha:** acciones según el estado y `allowedTransitions` (principal, secundaria y «Más»), diálogos con motivo obligatorio, finalizar desde la oficina (marca los pasos que faltan, guarda el resultado y cierra) e historial agrupado por cambio.
   - **Conflictos:** si otra persona cambió la orden, el diálogo dice quién y cuándo, muestra cómo quedó y permite «Guardar lo mío igual» (reintenta con la versión nueva) o dejarla como está. Sin conexión, lo escrito queda en el diálogo y se puede reintentar.
   - **Inicio** de propietario y coordinador: reemplaza los primeros pasos del Hito 2 por «Necesitan atención» (atrasadas, esperando al cliente, en pausa), las visitas de hoy y las órdenes sin agendar. Los primeros pasos quedan solo para una empresa sin órdenes.
   - **Ficha del equipo:** historial de servicio real (últimas 20 órdenes) y botón «Nueva orden»; la ficha de la sede también tiene «Nueva orden».
5. ✅ **Pantallas del técnico** (16/12/2026), según el diseño `Visitas.dc.html`, pensadas para el celular. 23 tests unitarios nuevos y probado a mano en el navegador como Diego, en tamaño celular: finalizar una visita en curso, empezar otra y pausarla, con la API apagada para ver los errores de conexión.
   - **Mis visitas** es el inicio del técnico (y su ítem del menú). Propietario y coordinador la tienen en `/visitas` («Mis visitas» en el menú, dentro de «Más» en celular), porque en empresas chicas también salen.
   - **Hoy:** la visita en curso arriba («Seguir con la visita»), la próxima destacada con «Cómo llegar» y «Llamar», y después «Más tarde», «Frenadas hoy», «Pendientes de días anteriores» y «Terminadas hoy». **Próximas** agrupa por día; **Historial**, finalizadas y canceladas (de a 20, con «Ver más»). La pestaña queda en la URL (`?vista=`).
   - **Ficha de la visita:** dirección con link a Google Maps (por dirección, sin coordenadas), indicaciones de acceso, contacto y teléfono, qué hay que hacer, el equipo con sus datos y sus últimas intervenciones, y avisos si está en pausa, esperando aprobación o cancelada. Abajo, «Empezar», «Retomar» o «Seguir con la visita». Una visita que ya no es tuya dice «Esta visita ya no es tuya», sin nombres (la API no los da).
   - **Trabajo:** barra fija con cómo llegar y llamar. Cada paso, cada nota, el resultado (al salir del campo) y los materiales (al salir de una fila) se guardan solos. **Un paso se ve marcado recién cuando la API confirma;** si falla, queda como estaba con «Reintentar».
   - **Pausar** (motivos «Falta un repuesto», «No había nadie», «No pude entrar» u «Otro», más detalle), **pedir aprobación** y **finalizar** se confirman en una hoja. Finalizar lista lo que falta (tocás y te lleva), pregunta el equipo si estaba por identificar («No está en la lista» lo deja para la oficina) y muestra un resumen. Antes de cambiar el estado se vuelve a guardar el resultado y los materiales.
   - **Sin conexión:** lo escrito queda en la hoja («No se guardó. Tu texto sigue acá») y se puede reintentar; nada se marca como hecho sin respuesta de la API.
   - **Si la oficina cambia la visita mientras se trabaja:** reasignada → «Esta visita ya no es tuya», con lo escrito que no llegó a guardarse y «Copiar mi texto»; cancelada → «La oficina canceló esta visita» con el motivo; pausada o cerrada por la oficina → vuelve a la ficha con un aviso. Si solo cambió la versión y sigue en curso, el cambio de estado se reintenta solo una vez.
   - **Al finalizar:** «Visita finalizada», si quedó en el historial del equipo, y la próxima visita con «Cómo llegar».
   - En celular, la ficha y el trabajo no llevan la barra inferior: usan ese lugar para su propia barra de acciones (`data.focus` en la ruta).
6. ✅ **Cierre del hito** (16/12/2026): pruebas de interfaz con Playwright (`pnpm test:ui`, gratuito y local) y revisión de accesibilidad.
   - **Flujo vertical:** la propietaria crea una orden para el split de Juan Pérez y se la agenda a Diego para hoy; Diego la ve en «Hoy» desde el celular, la empieza, marca los pasos, escribe el resultado y la finaliza; la oficina la ve finalizada y la intervención aparece en el historial del equipo. En el medio se corta la conexión al marcar un paso: no se marca, aparece «No se guardó» y «Reintentar» lo guarda.
   - **Aislamiento por la interfaz:** alguien de Frío Norte que abre la dirección de una visita de ClimaSur ve «No encontramos esa empresa». Lo demás (otro técnico, IDs cambiados, concurrencia) ya está probado por API en los tests de integración.
   - **Entorno propio:** API en el puerto 3100 y web en el 4300, contra la base `ciclo_e2e_test`, que `pnpm --filter @ciclo/api db:e2e` crea, migra y siembra con la demo en cada corrida. No toca la base de desarrollo ni choca con `dev:api`/`dev:web`. Usa el Chrome instalado (no descarga navegadores). En CI es un job aparte con PostgreSQL de servicio; si falla, sube el reporte.
   - **Accesibilidad:** axe-core (WCAG 2.1 A y AA, más el tamaño de los objetivos táctiles de WCAG 2.2) sobre inicio, órdenes, agenda, alta de orden (también con errores), ficha de la orden, las tres pestañas de Mis visitas, la ficha de la visita, el trabajo y las hojas de «lo que falta» y de pausa. Sin fallas. Además, a mano y en la prueba: un paso se marca con la barra espaciadora, las hojas atrapan el foco, se cierran con Escape y devuelven el foco al botón que las abrió.
   - **Corregido:** el texto de las hojas de pausa y aprobación y la lista de equipos al finalizar anunciaban un mensaje de error que no existía (`aria-describedby` fijo); ahora solo cuando hay error. El botón «Empezar visita» ahora también queda descripto por el error cuando falla.
   - **Queda para una revisión con personas:** lector de pantalla real (NVDA/TalkBack) y zoom al 200 %. axe no pudo decidir el contraste de los botones de la barra fija y del contenido debajo de las hojas (por la superposición); los colores son los mismos tokens verificados en el resto.

## 6. Criterios de aceptación del hito (§15.3, sin próximo mantenimiento, que es del Hito 4)

- El propietario crea una orden para un equipo de un cliente y la asigna a un técnico; el técnico la ve en su lista de visitas.
- El técnico completa el checklist, registra el resultado y la finaliza; el historial del equipo muestra esa intervención.
- Un técnico no ve ni modifica órdenes de otro técnico; ninguna persona ve ni vincula datos de otra empresa (probado cambiando IDs).
- Si el guardado falla por conexión, el técnico ve un mensaje claro y puede reintentar sin duplicar el trabajo ni ver una confirmación falsa.
- Dos cambios simultáneos sobre la misma orden no generan una transición imposible.

## 7. Decisiones

Confirmadas el 08/12/2026 tal como se propusieron (revisables con el Hito 0):

1. **Un equipo por orden**, o ninguno («por identificar»). ¿Alcanza para el MVP?
2. **Checklist fijo por tipo de servicio**, sin editor de plantillas en este hito.
3. **Cierre directo por el técnico:** al finalizar, la orden pasa a `COMPLETED` sin revisión de la oficina. La validación por coordinación queda como política futura por empresa.
4. **Sin reapertura** de órdenes cerradas en este hito; un cierre por error se corrige con una nota en una orden nueva. Alternativa: permitir que coordinación reabra (`COMPLETED` → `IN_PROGRESS`) con motivo auditado.
5. **Historial del técnico:** ve sus órdenes cerradas, pero no las que le reasignaron a otro.
6. **Invitar técnicos** sigue fuera: en la demo ya existen (Diego en ClimaSur). Sin invitaciones, una empresa real no puede sumar personal; propongo hacerlo como incremento aparte apenas cierre este hito. → Hecho en [Invitaciones al personal](invitaciones-personal.md) (ADR-006).
7. **Diseño:** los incrementos 4 y 5 necesitan pantallas de Claude Design (coordinación y técnico). Conviene pedirlas mientras se hacen los incrementos 1 a 3.

## 8. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Estados que no reflejan el trabajo real | Máquina de estados aislada y testeada; los estados y transiciones son fáciles de cambiar antes de tener datos reales. |
| El técnico pierde trabajo por mala conexión | Guardado por paso (cada ítem del checklist se guarda solo), reintento idempotente y sin confirmación hasta que la API responde. Sin modo offline en este hito. |
| El técnico ve datos de más | Endpoints propios del técnico que devuelven solo lo necesario, en vez de reutilizar los de coordinación. |
| Zona horaria y agenda | Fechas guardadas como fecha local + horas en la zona de la empresa; tests con la zona de la empresa demo. |
| Número correlativo duplicado bajo concurrencia | Contador por empresa incrementado con `UPDATE … RETURNING` dentro de la transacción de alta + `UNIQUE (tenant_id, number)`. |
