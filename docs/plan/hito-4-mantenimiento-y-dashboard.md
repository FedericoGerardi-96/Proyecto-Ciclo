# Hito 4 — Próximo mantenimiento y dashboard: plan

> Estado: **cerrado** (21/12/2026) · Decisiones confirmadas el 17/12/2026 · Anterior: [Hito 3](hito-3-ordenes-y-tecnicos.md)
> Entregable del hito (especificación §16): MVP demostrable con la propuesta de valor central.
> Historia: HU-04 «Próxima oportunidad» (§17). Flujo: §5.5. Criterio pendiente del §15.3: «puedo crear la próxima fecha sugerida de mantenimiento».

## 1. Objetivo del usuario

- **Técnico, al cerrar una visita:** puede proponer cuándo conviene volver («en 6 meses»). No le suma un paso obligatorio.
- **Coordinador o propietario:**
  - ve qué equipos tienen un mantenimiento próximo o vencido y a quién contactar hoy;
  - prepara un mensaje de WhatsApp que manda a mano;
  - anota cómo le fue con el cliente;
  - cuando el cliente confirma, crea la orden nueva sin volver a cargar los datos.
- **Inicio:** responde «¿qué necesita mi atención hoy?»: órdenes de hoy, sin asignar, en curso y terminadas, más los mantenimientos para contactar.
- **Resultado:** el ciclo `trabajo → informe → próxima oportunidad` (§1) se cierra y vuelve a empezar con una orden nueva.

## 2. Reglas de negocio

- **Plan de mantenimiento:** es una fecha objetivo para un equipo, separada de la orden histórica.
  - Guarda de dónde salió: la orden en la que se propuso, o una carga a mano desde la ficha del equipo.
  - Guarda un intervalo opcional en meses, solo como referencia para proponer la fecha siguiente.
- **Un plan abierto por equipo.** Proponer otro sobre un equipo que ya tiene uno abierto cambia la fecha de ese plan; no crea uno nuevo. Así no se duplica el contacto (§5.5.6).
- **Estados guardados:**

  | Estado | Significa |
  | --- | --- |
  | `PENDING` | Todavía no se contactó al cliente. |
  | `CONTACTED` | Hubo al menos un contacto sin respuesta definitiva. |
  | `CONFIRMED` | El cliente aceptó y hay una orden nueva. |
  | `DISMISSED` | El cliente no quiere, o el equipo ya no está. Lleva motivo. |

- **Estados que se calculan:** «próximo» y «vencido» no se guardan. Salen de comparar la fecha con el día de hoy en la zona horaria de la empresa, igual que «atrasada» en las órdenes.
  - **Próximo:** abierto y vence dentro de los próximos 30 días (decisión 3).
  - **Vencido:** abierto y con la fecha ya pasada.
- **Contactos:** cada uno queda registrado con canal, resultado, nota opcional, quién y cuándo.
  - Canales: WhatsApp, teléfono, otro.
  - Resultados: no contestó, volver a llamar, confirmó, no quiere.
  - El historial de contactos no se edita (igual que los eventos de las órdenes).
  - Si en los últimos 3 días ya hubo un contacto, la pantalla lo avisa, pero no lo bloquea.
- **Confirmar crea una orden nueva** (§5.5.5):
  - Tipo de servicio «mantenimiento preventivo», para el mismo equipo y la misma sede.
  - Queda vinculada al plan, que pasa a `CONFIRMED`; nunca se reutiliza la orden anterior.
  - Se puede agendar en el mismo paso, con fecha y técnico, o dejar sin agendar.
- **Al finalizar la orden de un plan confirmado:** el técnico o la oficina pueden proponer el próximo, y el ciclo sigue.
- **Mensaje de WhatsApp:** un texto armado con el nombre del cliente, el equipo y la empresa.
  - Se abre con un enlace `wa.me` al teléfono del cliente, sin API de WhatsApp ni costos.
  - Ciclo no manda nada solo (HU-04: «sin mensajes automáticos no solicitados»).
- **Lenguaje:** la fecha es «sugerida», nunca «obligatoria» ni «vence la garantía». El software no afirma que sea un mandato técnico (§5.5).

## 3. Permisos (§3.2)

| Operación | Propietario | Coordinador | Técnico |
| --- | :---: | :---: | :---: |
| Ver planes, contactos y el inicio | Sí | Sí | No (ve solo el próximo servicio del equipo en su visita) |
| Crear o cambiar la fecha, registrar contacto, confirmar, descartar | Sí | Sí | No |
| Proponer el próximo mantenimiento al finalizar una visita | Sí | Sí | Solo en sus visitas |

## 4. Modelo de datos (propuesta)

```text
maintenance_plans    (id, tenant_id, equipment_id, due_on date, interval_months?, status,
                      dismiss_reason?, source_work_order_id?, confirmed_work_order_id?,
                      note?, version, created_by_membership_id, timestamps)
maintenance_contacts (id, tenant_id, maintenance_plan_id, channel, outcome, note?,
                      contacted_by_membership_id, contacted_at)
```

- **Aislamiento (ADR-004):** `tenant_id` y FK compuestas en todo, más RLS igual que el resto.
  - En el plan: `(tenant_id, equipment_id)`, `(tenant_id, source_work_order_id)` y `(tenant_id, confirmed_work_order_id)`.
  - En el contacto: `(tenant_id, maintenance_plan_id)`.
- **Índice único parcial** de un plan abierto por equipo: `(tenant_id, equipment_id) WHERE status IN ('PENDING','CONTACTED')`.
- **CHECK:**
  - intervalo entre 1 y 60 meses;
  - motivo obligatorio si está descartado;
  - orden obligatoria si está confirmado.
- **Permisos de la base:** la API solo tiene `SELECT` e `INSERT` sobre `maintenance_contacts`.
- **Índice por vencimiento:** `(tenant_id, status, due_on)`, para el listado y el inicio.
- **Concurrencia:** `version`, como en las órdenes. Dos personas no confirman el mismo plan dos veces.
- **Por qué no una columna en `equipment`:** el plan tiene estado, contactos y orden resultante propios, y el historial de planes cerrados sirve para las métricas del §1.6 («contactados y convertidos en visitas»).

## 5. Incrementos

1. ✅ **Modelo y dominio** (17/12/2026). Migración `20261217120000_maintenance_plans`, reglas en `maintenance/domain/maintenance-plan.ts` (22 tests unitarios), planes demo y 16 tests de integración nuevos (15 en `maintenance-model.int-spec.ts` y 1 en `demo-seed.int-spec.ts`).
   - **Orden confirmada:** se guarda en el plan (`confirmed_work_order_id`, única por empresa); la marca «Desde mantenimiento» de la orden sale de esa relación. No hace falta una columna en `work_orders`.
   - **Que las órdenes de origen y confirmada sean del mismo equipo lo valida la API,** no una FK: una FK con el equipo ataría el plan a los cambios de la orden (equipo por identificar, cambio de sede).
   - **Fechas aceptadas:** al finalizar una visita, solo futuras; la oficina puede cargar una pasada (hasta un año atrás) y hasta 5 años adelante.
   - **«Confirmó» y «No quiere»** no se registran como contacto suelto: van con la confirmación o el descarte, en la misma operación.
   - **Datos demo:** los de la §10 del pedido de diseño, relativos al día en que se corre el seed. El «Confirmó» del Consorcio queda en el momento en que se creó la orden #0008.
2. ✅ **API** (18/12/2026), ajustada a los diseños de la etapa 4. 21 tests de integración nuevos en `maintenance-api.int-spec.ts`.
   - `GET /maintenance-plans`: una pestaña (`view`: para contactar, más adelante, confirmados, descartados), agrupada por cliente y sede y paginada por grupo, con los conteos, la búsqueda, el último contacto, los avisos y lo que se puede ofrecer en la misma visita;
   - `GET /maintenance-plans/sites/:siteId`: los abiertos de una sede, para la hoja de contacto;
   - `POST /maintenance-plans`: crea, o reemplaza el abierto del equipo y responde la fecha anterior;
   - `PATCH /maintenance-plans/:id`: fecha, intervalo y nota;
   - `POST /maintenance-plans/contacts`, `/confirm` y `/dismiss`: sobre uno o varios planes de la misma sede, cada uno con su `version`. Confirmar crea una orden por equipo con la misma agenda;
   - `GET /equipment/:id/maintenance`: el vigente con sus contactos, y los anteriores;
   - `nextMaintenance` opcional al finalizar, en `/my-visits` y en `/work-orders`, en la misma transacción que el cierre;
   - la ficha de la orden trae `fromMaintenancePlan` y `nextMaintenance`; la visita del técnico, solo la fecha (`nextMaintenanceDue`);
   - `GET /dashboard`: los conteos y hasta 5 clientes para contactar. Las listas de órdenes del inicio siguen saliendo de `GET /work-orders`, que suma el filtro `unassigned`.
   - **Al reemplazar un plan,** queda a nombre de quien sugirió la fecha nueva y conserva su estado y sus contactos.
   - **«Finalizadas esta semana»** cuenta por la fecha agendada, de lunes a hoy, para que coincida con la lista filtrada a la que lleva.
   - **Quedó afuera,** porque los diseños no lo usan: filtrar mantenimientos por cliente, técnico o rango de fechas.
   - **El mensaje de WhatsApp** se arma en la web (incremento 4).
3. ✅ **Pedido de diseño** para Claude Design (`docs/design/brief-etapa-4-mantenimiento.md`; diseños listos el 18/12/2026), en paralelo a los incrementos 1 y 2:
   - **Mantenimientos:** listado, ficha del plan con contactos, hoja de contacto con WhatsApp, confirmar y descartar;
   - el **inicio** nuevo;
   - el **próximo servicio** en la ficha del equipo;
   - la propuesta al **finalizar**, en la hoja del técnico y en el cierre de la oficina.
4. ✅ **Pantallas** (21/12/2026), según los diseños de la etapa 4. Probadas a mano en escritorio y celular contra la API.
   - **Mantenimientos** (`features/maintenance/`): va en el menú después de Órdenes y, en el celular, dentro de «Más». Tiene las pestañas, el buscador, el filtro de vencimiento, los grupos por cliente y una hoja para contactar, registrar, confirmar, cambiar la fecha y descartar. La hoja también avisa cuando otra persona resolvió el plan antes.
   - **El mensaje de WhatsApp** lo arma la web y se abre con `wa.me` en otra pestaña. Ciclo no manda nada solo.
   - **El inicio** usa `GET /dashboard`: cinco números que llevan a sus listas, «Para contactar» y un cuarto paso en los primeros pasos. La sección «Sin agendar» se reemplaza por el número «Sin asignar».
   - **La lista de órdenes** suma dos filtros, que son a donde llevan los números: «Sin asignar» (`?tecnico=nadie`) y «Esta semana» (`?fecha=semana`).
   - **La ficha del equipo** muestra el próximo mantenimiento con sus atajos, deja sugerir uno si no hay y lista los anteriores.
   - **La orden** muestra la marca «Desde mantenimiento». Al finalizar, tanto la orden como la visita del técnico preguntan cuándo conviene volver.
   - **Tests:** 26 tests unitarios nuevos en la web (de 126 a 152).
5. ✅ **Cierre del hito** (21/12/2026), según el §16: usabilidad, estados vacíos, rendimiento y acceso móvil.
   - **Flujo completo en Playwright** (`e2e/maintenance-flow.spec.ts`), con el roof top del Consorcio Rivadavia:
     1. La propietaria crea la orden y se la agenda a Diego para hoy.
     2. Diego la hace desde el celular y, al finalizar, sugiere volver en 10 días.
     3. La oficina lo ve en «Para contactar», registra que el cliente confirmó y agenda la visita con Diego.
     4. Se crea una orden nueva con la marca «Desde mantenimiento», y el plan pasa a «Confirmados».
   - **Accesibilidad:** la revisión axe ahora cubre todo lo nuevo:
     - Mantenimientos y sus pestañas de solo lectura;
     - el estado «sin resultados»;
     - las hojas de contacto, registrar con motivos, confirmar con error y cambiar fecha con error;
     - la ficha del equipo;
     - la hoja de finalizar del técnico con la fecha sugerida;
     - el inicio y Mantenimientos en el celular.

     No quedan fallas. Lo que se corrigió:
     - los números del inicio tenían un `aria-label` distinto del texto visible y ahora se leen tal cual;
     - con una hoja modal abierta, axe medía los botones que quedan tapados detrás de ella, que no se pueden tocar. Ahora se revisa solo la hoja (`a11yViolations(page, '[role="dialog"]')`).
   - **Estados vacíos:** cada sección tiene el suyo, con prueba unitaria (2 nuevas en la web, que llega a 154):
     - Mantenimientos: sin ninguno sugerido, sin resultados (también con axe) y cada pestaña vacía; en «Para contactar» dice cuál es el próximo y lleva a «Más adelante»;
     - el inicio: «Nadie para contactar» con el próximo, y el cuarto paso de los primeros pasos;
     - la ficha del equipo: «Sin mantenimiento sugerido».
   - **Rendimiento,** medido con la demo y el registro de sentencias de PostgreSQL solo para el rol de la API (después se volvió a dejar como estaba):

     | Pedido | Consultas | Respuesta |
     | --- | --- | --- |
     | `GET /dashboard` | 38 | 45-55 ms |
     | `GET /maintenance-plans` | ~34 | 36-41 ms |

     Las consultas incluyen sesión, empresa y transacción con RLS. Prisma carga las relaciones en lote, así que la cantidad no crece con los clientes de la página. Ninguna sentencia superó 1 ms. Los filtros usan los índices que ya existían (`maintenance_plans (tenant_id, status, due_on)` y `(tenant_id, equipment_id)`, `work_orders (tenant_id, status)` y `(tenant_id, scheduled_date)`), así que no hizo falta agregar índices. Hay que volver a medir con datos de una empresa real.
   - **Celular:** una prueba nueva entra como propietaria con un teléfono. Comprueba que la barra de abajo es Inicio, Órdenes, Clientes, Equipos y Más, y que Mantenimientos se abre desde «Más» con su hoja.
   - **Queda para una revisión con personas:** lector de pantalla real y zoom al 200 %, igual que en el Hito 3.

## 6. Criterios de aceptación del hito

Cumplidos. Cada uno tiene prueba: el flujo de Playwright y los tests de integración de `maintenance-api.int-spec.ts` y `maintenance-model.int-spec.ts`:

- el técnico finaliza y deja sugerido el próximo;
- otra empresa no ve ni toca los planes;
- dos confirmaciones simultáneas crean una sola orden;
- el técnico no accede a mantenimientos ni al inicio.

- Al finalizar una visita, el técnico propone el próximo mantenimiento. El equipo muestra la fecha sugerida, y la intervención histórica no cambia (HU-04).
- El inicio muestra los mantenimientos vencidos y próximos de la empresa, nunca los de otra (probado cambiando IDs).
- El coordinador registra un contacto y prepara el WhatsApp; Ciclo no manda nada solo.
- Al confirmar, se crea una orden nueva vinculada al plan, y el plan deja de aparecer como pendiente. Dos confirmaciones simultáneas crean una sola orden.
- Un técnico no ve ni administra planes, salvo proponer el próximo en sus visitas.

## 7. Decisiones

Confirmadas el 17/12/2026 tal como se propusieron:

1. **¿Quién propone?** El técnico propone al finalizar y la propuesta queda firme, sin revisión de la oficina, que puede cambiar la fecha después. Alternativa: que quede «a revisar» hasta que la oficina la acepte.
2. **Intervalos sugeridos:** botones de 3, 6 y 12 meses, más «otra fecha». Sin valores por tipo de equipo, para no presentar un intervalo como criterio técnico (§5.5).
3. **«Próximo» = vence dentro de 30 días.** Fijo en este hito; configurable por empresa más adelante.
4. **Una orden por plan confirmado.** Un equipo por orden, como decidimos en el Hito 3. Si el cliente tiene tres splits, son tres planes y tres órdenes. Agrupar varios equipos de la misma sede en una visita queda para después; es la queja más probable en la prueba con empresas.
5. **Sin recordatorios automáticos** ni avisos por email o push. El inicio es el recordatorio.
6. **El inicio sin gráficos.** Conteos que llevan a listas filtradas, y las listas cortas de lo que hay que hacer hoy (§7.1: «no diseñar un clon genérico de dashboard»).
7. **Diseño:** el incremento 4 necesita pantallas de Claude Design. El pedido se escribe en el incremento 3, que puede salir ya mismo.

## 8. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La fecha se lee como una obligación técnica | Textos de «sugerida», sin intervalos por defecto según el equipo, revisión del texto en el pedido de diseño. |
| Contactos repetidos al mismo cliente | Un plan abierto por equipo, historial de contactos visible y aviso si hubo uno en los últimos 3 días. |
| Inicio lento al crecer los datos | Un solo pedido, conteos con índices por `(tenant_id, status, fecha)`, medido en el cierre. |
| Un cliente con muchos equipos recibe varios mensajes | El listado agrupa por cliente y sede, para contactar una vez por todos sus equipos. Agrupar las órdenes queda para después (decisión 4). |
