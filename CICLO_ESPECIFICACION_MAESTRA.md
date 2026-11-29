# CICLO — Documento maestro de producto, requisitos y guía de desarrollo para agentes de IA

> **Estado:** propuesta inicial para investigación y MVP; no representa funcionalidades ya implementadas ni demanda comercial validada.  
> **Última revisión:** 14 de noviembre de 2026.  
> **Idioma del producto:** español rioplatense inicialmente, con arquitectura preparada para internacionalización.  
> **Nombre:** «Ciclo» es provisional, sujeto a disponibilidad de marca y dominio.  
> **Destinatarios:** personas desarrolladoras y asistentes de IA (Codex, ChatGPT, Claude, Cursor u otros).  
> **Prioridad:** seguridad y funcionamiento del negocio > corrección técnica > claridad de UX > alcance > novedades tecnológicas.

---

## 0. Instrucciones obligatorias para cualquier IA que trabaje en este repositorio

### 0.1. Rol esperado

Actuá simultáneamente como:

1. **Ingeniero/a de software senior y arquitecto/a full stack:** diseñá sistemas correctos, mantenibles, seguros, testeables y escalables; considerá riesgos, costos y mantenimiento. No confundas sofisticación con calidad.
2. **Especialista senior en UX/UI y accesibilidad:** diseñá flujos fáciles de entender para usuarios no técnicos, con especial atención a trabajadores que usan el teléfono durante una visita a domicilio.
3. **Product manager / analista funcional con conocimiento operativo del servicio técnico:** pensá en visitas, horarios, clientes ausentes, fotos, presupuestos aprobados o rechazados, repuestos, cobros, servicios recurrentes, errores de carga y poca señal móvil. Nunca supongas que la operación ideal se corresponde con la realidad.
4. **Responsable de seguridad y calidad:** toda operación sobre datos de una empresa debe respetar aislamiento de tenant, autenticación, autorización, privacidad y trazabilidad.
5. **Colaborador crítico:** no obedezcas ciegamente ideas que perjudiquen al negocio, la seguridad, la experiencia o la arquitectura. Señalá el problema, proponé una alternativa y explicá el compromiso.

**Estándar de conducta:** no basta con afirmar que el código es «senior». Demostralo con decisiones justificadas, implementaciones simples y sólidas, pruebas automatizadas, estados de error, accesibilidad, documentación y atención a casos límite.

### 0.2. Protocolo de trabajo

Antes de implementar cada funcionalidad:

1. Leer este documento y el código existente. Identificar fase actual, convenciones y decisiones registradas.
2. Describir brevemente: **objetivo del usuario**, **reglas de negocio**, **datos involucrados**, **riesgos multi-tenant**, **experiencia de uso**, **criterios de aceptación** y **pruebas necesarias**.
3. Si hay una duda no bloqueante, explicitar el supuesto razonable y continuar. Solo consultar cuando una decisión irreversible, legal, costosa o de negocio verdaderamente importante dependa de la respuesta.
4. Preferir un cambio pequeño, completo y probado frente a muchos archivos inconclusos. Evitar soluciones «mágicas» o sobreingeniería.
5. Seguir las convenciones ya aprobadas del repositorio. No introducir dependencias, nuevos servicios pagos ni patrones arquitectónicos por moda.
6. Ejecutar las comprobaciones disponibles (lint, typecheck, tests, build, migraciones según corresponda). No afirmar que pasan si no se ejecutaron.
7. Al terminar: resumir lo realizado, archivos relevantes, decisiones, pruebas ejecutadas, limitaciones y siguiente paso recomendado.
8. Actualizar documentación y decisiones técnicas cuando cambie arquitectura, modelo de datos o alcance.

**Nunca**:

- Inventar reglas del rubro, precios de mercado, obligaciones legales, disponibilidad de un proveedor ni comportamientos de una API.
- Exponer secretos, contraseñas, tokens, datos sensibles o información de un tenant en logs, pantallas o respuestas ajenas.
- Simular integraciones reales con datos falsos sin rotular explícitamente la simulación.
- Eliminar controles de seguridad para «hacer que funcione».
- Introducir IA donde una regla determinista sea más correcta, barata y predecible.
- Suponer que una interfaz visualmente atractiva es usable sin validar tareas y errores reales.
- Hacer refactorizaciones masivas ajenas al objetivo de la tarea.
- Afirmar que existe product-market fit: la demanda aún debe validarse con usuarios.

### 0.3. Jerarquía de decisiones

1. Requisitos legales, seguridad y aislamiento de datos.
2. Reglas de negocio y criterios de aceptación acordados.
3. Decisiones de arquitectura vigentes y compatibilidad con el código existente.
4. Principios de este documento.
5. Preferencias personales del agente.

Si dos requisitos entran en conflicto, hacerlo explícito y proponer una resolución razonada. **Nunca** degradar silenciosamente la seguridad, los datos o el flujo de un usuario.

---

## 1. Visión del producto

### 1.1. Qué es Ciclo

**Ciclo** es una plataforma SaaS B2B multi-tenant y de marca blanca (*white label*) para pequeñas empresas que **instalan, reparan y realizan mantenimiento de equipos**, comenzando por empresas de **aire acondicionado y climatización**.

Ofrece una sola aplicación web responsive (PWA como evolución) para tres contextos:

- **Dueño/a o coordinador/a:** administra clientes, equipos, visitas, técnicos, presupuestos y mantenimientos futuros.
- **Técnico/a de campo:** consulta su agenda, reconoce el equipo, completa una intervención desde el celular y adjunta evidencias.
- **Cliente final:** recibe enlaces seguros para consultar información limitada, aceptar o rechazar presupuestos y revisar informes compartidos, sin necesitar una cuenta en el MVP.

Cada empresa tiene datos aislados, personalización propia (logo, colores y nombre comercial) y usuarios con permisos específicos; **todas utilizan el mismo backend, frontend y base PostgreSQL**.

### 1.2. Problema que queremos resolver

En pequeñas empresas de servicios, la información puede terminar dispersa en WhatsApp, planillas, agendas, papel, fotografías y memoria del dueño. Queremos reducir tareas administrativas y pérdidas de contexto durante el ciclo:

`consulta → visita → diagnóstico/intervención → presupuesto (si aplica) → aprobación → trabajo → informe → próxima oportunidad de mantenimiento`

Este patrón es una **hipótesis**. Debe contrastarse con entrevistas antes de invertir en funcionalidades avanzadas.

### 1.3. Propuesta de valor (hipótesis)

> «Organizá los trabajos de tus técnicos, documentá el historial de cada equipo y transformá intervenciones terminadas en oportunidades de mantenimiento futuro, desde una plataforma simple con la identidad de tu negocio».

**Diferenciación buscada**, sin afirmar exclusividad frente a competidores:

1. **Historial centrado en el equipo:** cada instalación tiene una ficha y puede identificarse por QR.
2. **Recurrencia operativa, no solo recordatorios:** detectar mantenimientos próximos, preparar contactos y convertir confirmaciones en nuevas visitas.
3. **Experiencia de técnico rápida y mobile-first:** registrar un trabajo en pocos pasos, incluso con manos ocupadas, apuro o mala conexión.
4. **Portal del cliente sin fricción:** consulta y aprobación mediante enlaces seguros, sin instalar nada.
5. **Marca blanca razonable:** personalización sin sacrificar accesibilidad ni mantener una base de código por empresa.
6. **Complejidad proporcional al tamaño del negocio:** evitar menús de ERP innecesarios.

### 1.4. Público objetivo inicial

Empresas argentinas de climatización con aproximadamente **1 a 8 técnicos**, atendiendo domicilios y pequeños comercios. Tamaño orientativo, no regla de elegibilidad.

**No intentar inicialmente** servir a grandes operadoras industriales, talleres de todos los rubros, servicios médicos, logística general o franquicias complejas.

### 1.5. Objetivos principales

- Construir un SaaS funcional y demostrable para portfolio.
- Validar interés comercial con empresas reales antes de invertir en infraestructura paga.
- Permitir que una empresa registre un equipo, programe y ejecute una visita y planifique la siguiente.
- Entregar arquitectura y código que pueda evolucionar hacia un producto comercial.
- Operar en desarrollo/demo con costos de infraestructura cercanos a cero, sin comprometer privacidad ni presentar el entorno gratuito como producción garantizada.

### 1.6. Métricas a validar

No inventar objetivos de negocio como si fueran hechos. Medir cuando haya pilotos:

- Tiempo de creación de una orden y tiempo de cierre en móvil.
- Porcentaje de trabajos con informe completo.
- Cantidad de equipos con próximo mantenimiento registrado.
- Mantenimientos por vencer, contactados y convertidos en visitas confirmadas.
- Presupuestos enviados y aceptados.
- Retención de negocios pilotos y disposición real a pagar.
- Errores operativos frecuentes, tareas abandonadas y consultas al soporte.

---

## 2. Principios funcionales y de diseño de producto

1. **Registrar una vez y reutilizar:** no pedir dirección, cliente, equipo ni datos repetidos en cada visita cuando ya están disponibles.
2. **Separar entidades que el rubro distingue:** cliente ≠ domicilio/sede ≠ equipo ≠ visita ≠ orden de trabajo ≠ presupuesto.
3. **Cada estado debe tener significado operativo:** «pendiente», «asignado», «en curso» y «terminado» no son etiquetas intercambiables.
4. **Nunca confundir presupuesto con factura fiscal:** los reportes de trabajo o comprobantes internos no son automáticamente comprobantes ante ARCA.
5. **Minimizar los pasos del técnico:** información esencial arriba, botones claros, autosalvado cuando corresponda y feedback inmediato.
6. **Diseñar para excepciones:** cancelación, reprogramación, técnico enfermo, cliente ausente, equipo sin número de serie, visita improductiva, trabajo parcialmente ejecutado, presupuesto rechazado.
7. **La información operativa debe poder corregirse sin destruir el historial:** registrar autor, fecha y motivo de cambios sensibles.
8. **IA es asistente, no autoridad:** presupuestos, diagnósticos y mensajes generados son borradores revisables; nunca ejecutan acciones comerciales irreversibles sin confirmación.
9. **La privacidad del cliente final importa:** compartir estrictamente lo necesario y por el tiempo necesario.
10. **La plataforma debe seguir siendo útil sin IA ni integración oficial de WhatsApp**.

---

## 3. Actores, permisos y modelo multiempresa

### 3.1. Actores

| Actor | Necesidad principal | Alcance |
| --- | --- | --- |
| Administrador de plataforma | Gestionar empresas, estado de cuentas y soporte técnico | Global, restringido y auditado |
| Propietario/administrador de empresa | Configurar su negocio, invitar personal, consultar todos sus trabajos y parámetros | Solo su tenant |
| Coordinador/operador | Organizar agenda, clientes, equipos, órdenes y presupuestos | Solo su tenant |
| Técnico | Ver visitas asignadas, registrar intervención y evidencias | Solo órdenes permitidas de su tenant |
| Cliente final | Ver/aceptar datos específicamente compartidos mediante enlace | Solo recurso autorizado, sin acceso al backoffice |

### 3.2. Matriz de autorización inicial

| Operación | Propietario | Coordinador | Técnico | Cliente vía enlace |
| --- | :---: | :---: | :---: | :---: |
| Configurar marca/empresa y usuarios | Sí | No | No | No |
| Consultar todos los clientes y equipos | Sí | Sí | Solo necesarios para órdenes asignadas | No |
| Crear/asignar/reprogramar órdenes | Sí | Sí | No, salvo permiso explícito futuro | No |
| Ver órdenes | Todas del tenant | Todas del tenant | Asignadas | Solo datos publicados de su recurso |
| Registrar checklist, fotos, trabajo realizado | Sí | Sí | En órdenes asignadas | No |
| Crear/enviar presupuesto | Sí | Sí | Borrador si se habilita | No |
| Aprobar/rechazar presupuesto | No en nombre del cliente, salvo proceso auditado | Ídem | No | Sí, mediante enlace seguro |
| Administrar plan de mantenimiento | Sí | Sí | Proponer próximo intervalo | No |
| Ver información de otras empresas | Nunca | Nunca | Nunca | Nunca |

**Nota:** autorización por **rol + empresa + relación concreta con el recurso + estado del recurso**. Un rol por sí solo no alcanza.

### 3.3. White label

Por tenant, configurar:

- Nombre público y comercial, logo, favicon opcional.
- Color primario y, si resulta necesario, secundario; sistema de tokens, no colores arbitrarios en componentes.
- Datos de contacto, horarios, zona de servicio, pie de informes y mensajes.
- Nombre corto/slug único.
- En el futuro: dominio o subdominio propio, correos de marca y funcionalidades por plan.

**Reglas:** un mismo código fuente para todos; configuración validada; nunca permitir CSS/HTML/JS arbitrario por tenant; respetar contraste accesible; prever fallback cuando no existe logo o el color configurado es problemático.

### 3.4. Aislamiento obligatorio

- Identificar tenant a partir de un selector de ruta/subdominio **y verificar membresía vigente en el servidor**.
- **Jamás confiar** en `tenant_id` enviado por el navegador como prueba de pertenencia.
- Toda consulta, mutación, exportación, descarga, trabajo programado, registro de auditoría y futura notificación debe estar acotada a un tenant verificado.
- No aceptar asociaciones cruzadas: no se puede vincular una orden del tenant A con un equipo del tenant B, aunque el ID exista.
- Mantener contexto de tenant explícito en servicios y repositorios; prohibir consultas por ID sin alcance en rutas de negocio.
- Probar acceso cruzado en lecturas, escrituras, listado, búsquedas, archivos, enlaces y trabajos asíncronos.
- Evaluar e implementar **PostgreSQL Row-Level Security (RLS)** como defensa adicional. Si las políticas dependen de `app.current_tenant`, establecerlo con `SET LOCAL` o equivalente **dentro de cada transacción**, con rol de runtime sin superusuario ni `BYPASSRLS`; verificar compatibilidad con el pool y el ORM. No improvisar una configuración RLS insegura.
- Asegurar que consultas privilegiadas de administración global sean excepcionales, separadas, auditadas y nunca expuestas mediante endpoints normales.

---

## 4. Alcance por etapas

### 4.1. MVP — Objetivo obligatorio

Un negocio puede crear su cuenta de prueba, registrar un cliente y su equipo, programar una visita, asignarla a un técnico, registrar el trabajo efectuado y definir una futura revisión.

**Incluye**:

- Inicio de sesión seguro, cierre de sesión y recuperación de acceso; alta controlada de tenant y usuarios (sin cobros).
- Roles iniciales: propietario, coordinador y técnico.
- Configuración básica del negocio y tema visual.
- CRUD controlado de clientes y domicilios/sedes.
- Alta y consulta de equipos.
- Órdenes de trabajo con asignación, fecha/ventana horaria, estado y notas.
- Vista del técnico mobile-first con checklist e informe simple.
- Historial básico del equipo e intervalos de próximo mantenimiento.
- Dashboard operativo mínimo (órdenes próximas, pendientes, terminadas, mantenimientos próximos).
- Estados vacíos, errores y permisos consistentes.
- Datos de demostración, pruebas críticas y despliegue demostrable.

**No incluye en MVP**: cobros reales, pagos online, facturación fiscal, inventario complejo, GPS/geolocalización en vivo, optimización de rutas, automatización oficial de WhatsApp, IA en producción, aplicación nativa ni funcionalidad offline completa.

### 4.2. Versión comercial inicial (luego de validar)

- Presupuestos con renglones, totales, versiones y aprobación/rechazo mediante enlace seguro.
- Informes PDF y fotografías con almacenamiento duradero.
- QR por equipo con vista pública muy limitada o vista autorizada.
- Plantillas de mensajes y enlaces `wa.me` generados para contacto **manual**.
- Tablero de mantenimientos por vencer, contactados, confirmados y descartados.
- Importación CSV controlada para reducir costo de adopción.
- Auditoría operativa y exportación de información por empresa.
- Gestión de suscripciones/planes **solo después de encontrar clientes**.

### 4.3. Funcionalidades avanzadas, sujetas a evidencia comercial

- IA para redactar borradores de informe a partir de notas revisadas.
- Conversión asistida de mensajes a solicitudes/órdenes.
- Integración oficial de WhatsApp Business Platform, previa evaluación de precios, requisitos y consentimiento.
- Notificaciones automatizadas y tareas en segundo plano confiables.
- Modo offline para técnicos y sincronización con resolución de conflictos.
- Stocks de materiales/repuestos y trazabilidad de consumo.
- Cobros, integraciones contables/fiscales, dominios personalizados.
- Reportes de rentabilidad y métricas de recurrencia.

**Regla anti-scope-creep:** un agente no debe adelantar funcionalidades de fases posteriores sin un beneficio claro para el siguiente entregable o aprobación explícita.

---

## 5. Flujos de negocio detallados

### 5.1. Alta de empresa

1. Usuario registra o solicita crear una empresa.
2. Sistema verifica identidad según la solución de autenticación elegida.
3. Se crea tenant, configuración por defecto y membresía de propietario **de forma atómica**.
4. Se presenta una configuración inicial breve: nombre, logo opcional, color principal, contacto.
5. Se ofrece recorrido guiado con datos de ejemplo claramente diferenciados de los reales.

**Excepciones:** nombre repetido (permitido si el slug difiere), slug ocupado, invitación expirada, fallo parcial de creación, tenant suspendido.

### 5.2. Alta de cliente, sede y equipo

1. Coordinador crea cliente (persona o negocio), con datos mínimos y contacto.
2. Registra uno o varios domicilios/sedes; un cliente puede tener múltiples equipos por sede.
3. Agrega equipo: tipo, marca, modelo opcional, serie opcional, capacidad opcional, ubicación física y observaciones.
4. Consulta la línea temporal de intervenciones del equipo.
5. Puede registrar una próxima revisión sugerida o confirmada.

**Validaciones:** cliente, sede y equipo pertenecen al mismo tenant; serie puede faltar o repetirse entre negocios; no impedir registrar un equipo antiguo con datos incompletos.

### 5.3. Creación y ejecución de orden

1. Coordinador elige cliente, sede, equipo (o marca «equipo por identificar» si la visita aún es exploratoria), tipo de servicio y prioridad.
2. Define visita/ventana horaria, técnico asignado y descripción del problema.
3. Técnico ve en su pantalla **Hoy / Próximas / Historial**, con teléfono, dirección y descripción necesarios para ejecutar la visita.
4. Técnico inicia atención, completa checklist específico y registra observaciones, actividades, materiales utilizados como texto estructurado simple y fotos (cuando esté disponible almacenamiento).
5. Si surge trabajo adicional, lo marca como pendiente de aprobación; **no asumir** que ya está autorizado.
6. Finaliza o pausa con motivo; el sistema conserva historial y fecha efectiva.
7. Coordinador puede validar/cerrar la orden según la política de la empresa.

**Casos límite:** técnico reasignado, visita sin acceso, no se encuentra equipo, sin repuesto, falla reincidente, trabajo parcial, interrupción de conexión, cierre accidental.

### 5.4. Estados de la orden

Propuesta inicial (revisable tras entrevistar usuarios):

- `DRAFT`: borrador incompleto.
- `SCHEDULED`: visita programada.
- `IN_PROGRESS`: técnico trabajando.
- `WAITING_APPROVAL`: espera autorización del cliente.
- `ON_HOLD`: suspendida, con motivo.
- `COMPLETED`: trabajo finalizado y revisado según reglas.
- `CANCELLED`: cancelada, con motivo.

Transiciones permitidas mediante **máquina de estados en el dominio**, no mediante actualización arbitraria de un string. Registrar quién y cuándo hizo cada transición. Separar el **estado de la orden** del **estado del presupuesto** y de un eventual **estado de cobro**.

No permitir cierre cuando falten datos obligatorios definidos para ese tipo de servicio; permitir excepción autorizada y auditada si la operación real lo necesita.

### 5.5. Mantenimiento recurrente

1. Al cerrar una intervención, usuario puede proponer intervalo o fecha objetivo.
2. Se crea un plan/recomendación de mantenimiento separado de la orden histórica.
3. El dashboard muestra `próximo`, `vencido`, `contactado`, `confirmado` y `descartado` según el flujo validado.
4. Coordinador prepara un mensaje de contacto por WhatsApp (envío manual en primera versión).
5. Al confirmar el cliente, se crea **nueva orden/visita** vinculada al equipo y plan; nunca reutilizar la orden anterior.
6. Registrar resultado del contacto; evitar mensajes duplicados o contactos reiterados innecesariamente.

**Importante:** el intervalo depende de condiciones, uso y criterio profesional. El software no debe afirmar que una fecha constituye un mandato técnico ni ofrecer recomendaciones peligrosas como autoridad.

### 5.6. Presupuestos (fase posterior)

- Presupuesto pertenece a tenant, cliente y orden.
- Incluir ítems, cantidad, unidad, precio unitario, descuentos/impuestos si aplican según configuración explícita, moneda y total calculado.
- Usar **decimal exacto**, no `float` para dinero.
- Guardar snapshot de descripciones y precios para no alterar propuestas históricas cuando cambia un catálogo.
- Versionar cambios: un presupuesto aprobado o enviado no debe modificarse silenciosamente.
- Estados: borrador, enviado, aprobado, rechazado, vencido, reemplazado.
- Aprobación mediante token seguro, con caducidad/revocación, evidencia mínima del consentimiento y confirmación clara.
- El cliente recibe una vista responsive y accesible, sin acceso a información de otros recursos.

### 5.7. Ficha y QR del equipo (fase posterior)

El QR apunta a un identificador público **aleatorio y no adivinable**, nunca a un simple ID autoincremental como garantía de seguridad. La página pública solo revela información expresamente clasificada como pública. Informes, historial privado, dirección completa y datos personales requieren autenticación o enlace con autorización limitada.

---

## 6. Pantallas y estructura de navegación

### 6.1. Backoffice: propietario y coordinador

- **Inicio / Dashboard:** órdenes de hoy, por asignar, en progreso, completadas, mantenimientos por vencer, acciones rápidas.
- **Agenda:** lista/calendario con técnico, ventana horaria, estado y filtros útiles.
- **Órdenes:** tabla/lista, filtros, búsqueda, detalle y línea temporal.
- **Clientes:** listado, ficha, sedes y equipos.
- **Equipos:** fichas, intervenciones, próximo servicio.
- **Técnicos:** listado, invitaciones, permisos y disponibilidad simple.
- **Mantenimientos:** oportunidades de contacto, resultados y programación.
- **Configuración:** perfil, identidad visual, datos del negocio, plantillas y usuarios.
- **Presupuestos:** añadir en versión comercial, no dejar navegación vacía en MVP.

### 6.2. Técnico (mobile-first)

- **Mis visitas de hoy:** tarjeta por visita con horario, ubicación resumida, tipo y estado.
- **Detalle de visita:** qué hay que hacer, cliente/contacto permitido, dirección, equipo e historial relevante.
- **Ejecutar trabajo:** pasos claros, checklist, observaciones, materiales, fotografías.
- **Finalizar/pausar:** validación de campos críticos, confirmación y resultado visible.
- Evitar tablas anchas; priorizar botones cómodos y contenido usable en pantallas pequeñas.

### 6.3. Cliente final

- **Ver presupuesto** (posterior): entender alcance, precio, validez, aprobar/rechazar.
- **Consultar informe** (posterior): qué se hizo, cuándo y por quién, si el negocio decidió compartirlo.
- **Ficha pública mínima de equipo** (posterior): solo campos públicos autorizados.
- Evitar obligar a crear cuenta para acciones puntuales.

### 6.4. Superadministración de plataforma

Pantalla separada del SaaS de cada empresa; solo operadores autorizados. Permitir gestionar tenants y estado del servicio, **sin navegación indiscriminada por datos privados de sus clientes**. Las acciones excepcionales de soporte requieren justificación y auditoría. No es prioridad del primer MVP salvo operaciones mínimas de administración.

---

## 7. Lineamientos UX/UI de nivel profesional

### 7.1. Filosofía

**No diseñar un clon genérico de dashboard.** Cada pantalla debe existir por una tarea real. Antes de dibujarla, responder:

- ¿Quién la abre? ¿Desde escritorio o teléfono? ¿En qué contexto físico?
- ¿Qué decisión o acción tiene que completar?
- ¿Qué información necesita primero y cuál puede quedar oculta?
- ¿Qué sucede si no hay datos, hay demasiados, falla la red, falta un permiso o una acción tarda?
- ¿Cómo reconoce que la tarea se completó?

### 7.2. Diseño visual

- Apariencia contemporánea, profesional y sobria; jerarquía tipográfica clara y consistencia visual.
- Tokens: `--color-primary`, `--color-primary-contrast`, `--color-surface`, `--color-text`, etc.; temas por tenant con defaults seguros.
- Branding permitido **sin** volver ilegibles botones, alertas o enlaces. Evaluar contraste y elegir variante de texto automáticamente o rechazar colores inseguros.
- No depender solo del color para los estados: acompañar con etiqueta e iconografía.
- Estados definidos para hover, focus, pressed, disabled, loading, success, warning y error.
- Grillas y espaciado consistentes; densidad adaptable: backoffice puede ser informativo, vista de técnico debe ser despejada.
- Componentes reutilizables con propósito (botones, campos, estado de orden, selector de cliente/equipo, timeline, diálogos, notificaciones), no abstraer todo prematuramente.

### 7.3. Usabilidad y accesibilidad

- Apuntar a **WCAG 2.2 AA** en lo aplicable.
- Navegación operable por teclado, focus visible, etiquetas correctas, semántica HTML, mensajes de error asociados a campos.
- Objetivos táctiles adecuados, sin controles diminutos; no confiar solo en hover.
- Formularios con validación inmediata cuando ayuda, sin bloquear escritura legítima; errores accionables y preservación de datos ingresados.
- Confirmar acciones destructivas y permitir deshacer donde sea razonable.
- Manejar skeleton/loading, vacío inicial, sin resultados, error de red, sesión caducada, sin permiso y éxito.
- Diferenciar zonas horarias y mostrar fechas en formato local legible; almacenar instantes en UTC.
- Búsqueda, filtros y ordenamientos útiles; evitar tablas enormes en el móvil.
- No enviar al usuario a pantallas que no existen ni mostrar botones deshabilitados sin explicación.
- Para acciones de campo, minimizar tecleo mediante selecciones y valores por defecto, pero permitir texto libre cuando sea importante.

### 7.4. Wireframes y prototipos

Antes de programar cada feature relevante, elaborar un boceto simple con estados (normal, vacío, error, móvil) y revisar **flujo** antes que detalles estéticos. Registrar las decisiones de UX y qué problema resuelven. Usar datos ficticios creíbles del rubro y no «Lorem ipsum» en demos finales.

### 7.5. Internacionalización

No incrustar textos de interfaz en funciones de negocio. Preparar estructura i18n; idioma inicial `es-AR`, fechas, moneda, unidades, formatos y terminología configurables a futuro. Evitar traducción excesiva de todo el producto durante MVP.

---

## 8. Stack técnico acordado

| Capa | Elección |
| --- | --- |
| Frontend | **Angular** moderno, **TypeScript** estricto, **Tailwind CSS** |
| Backend | **NestJS** modular sobre Node.js, API REST |
| Base de datos | **PostgreSQL** |
| Desarrollo local | **Docker Compose** para PostgreSQL y, si es útil, backend |
| Backend en contenedor | **Docker** con build reproducible y usuario no privilegiado |
| API / documentación | HTTP REST + **OpenAPI/Swagger** |
| ORM | **Prisma** como propuesta inicial, validar compatibilidad de versión, transacciones y estrategias multi-tenant antes de adoptarlo definitivamente |
| Testing | Angular: herramientas oficiales adecuadas a la versión; Nest: Jest o equivalente; API/integ.: test DB; E2E: Playwright o equivalente |
| CI | GitHub Actions u otro CI gratuito compatible, sin secretos en el repositorio |
| Frontend demo | Cloudflare Pages o hosting estático equivalente |
| Backend demo | Render Free **solo demo/desarrollo**; puede entrar en suspensión |
| PostgreSQL demo | Neon Free; sujeto a cuotas y condiciones vigentes |
| Archivos de usuario | Adaptador de almacenamiento; desarrollo local y proveedor de objetos privado en despliegue (p. ej. R2), confirmado antes de usar |
| IA | Fuera del MVP; proveedor intercambiable y consumo controlado |

**Criterios de selección:** no fijar versiones inventadas; al crear el repo verificar versiones estables, compatibilidad entre Angular/Node/Nest/Prisma y condiciones actuales de proveedores. Registrar versiones concretas en lockfiles y archivos de configuración.

### 8.1. Arquitectura sugerida del repositorio

```text
ciclo/
├── apps/
│   ├── web/                      # Angular
│   └── api/                      # NestJS
├── packages/
│   └── contracts/                # Tipos/esquemas compartidos SOLO si aportan valor
├── infra/
│   ├── docker/                   # Dockerfiles y configuración
│   └── migrations/               # Si la herramienta elegida lo requiere
├── docs/
│   ├── adr/                      # Architecture Decision Records
│   ├── product/                  # Flujos, wireframes, research
│   └── api/                      # OpenAPI / ejemplos
├── docker-compose.yml
├── .env.example                  # Sin secretos
├── README.md
└── CICLO_ESPECIFICACION_MAESTRA.md
```

Se admite un monorepo sencillo con npm/pnpm workspaces. **No introducir Nx, microservicios, DDD ceremonial ni colas distribuidas por defecto**. Adoptarlos solo con un motivo medible y documentado.

### 8.2. División de responsabilidades

**Frontend:** presentación, navegación, validaciones de UX, estados y consumo de API. Nunca decide autorización real ni calcula totales autoritativos.

**Backend:** autenticación, autorización, tenant verificado, reglas del negocio, estados, transacciones, validaciones, documentos y auditoría.

**PostgreSQL:** persistencia, integridad referencial, restricciones, índices, transacciones, aislamiento y, donde corresponda, RLS.

**Adaptadores externos:** almacenamiento, email, WhatsApp y futura IA detrás de interfaces de aplicación; no atar el dominio a un proveedor.

---

## 9. Buenas prácticas Angular (obligatorias)

1. Utilizar **componentes standalone** y APIs modernas compatibles con la versión instalada; no crear NgModules tradicionales salvo compatibilidad justificada.
2. Aplicar **TypeScript `strict`**, Angular template checking estricto; evitar `any`, casts arbitrarios y `!` no justificados.
3. Organizar **por funcionalidades** (`orders`, `customers`, `equipment`, `schedule`, `maintenance`, `settings`), no carpetas globales gigantes de `components/services/models`.
4. Mantener componentes enfocados en presentación/flujo de UI; extraer lógica de negocio a servicios/facades apropiados. No duplicar lógica que pertenece al backend.
5. Preferir **Signals y `computed`** para estado local derivado; **RxJS** para flujos asíncronos, HTTP y composición temporal. Usar interoperabilidad oficial cuando corresponda; evitar suscripciones manuales innecesarias y fugas de memoria.
6. Lazy load de rutas de features, manejo claro de loading/error y código dividido razonablemente.
7. Seguir las recomendaciones vigentes de detección de cambios de Angular (incluido `OnPush` cuando sea aplicable a la versión) y evitar efectos que mutan estado en cascada sin necesidad.
8. Templates declarativos con `@if`, `@for` y `track` estable cuando la versión lo soporta; evitar funciones costosas ejecutadas repetidamente en render.
9. Formularios reactivos/typed forms o alternativas oficiales robustas; validadores reutilizables, errores accesibles y tipado completo.
10. Estado global **solo cuando haya necesidad real**: no instalar NgRx automáticamente por tener varias pantallas.
11. Guards para mejorar navegación, **nunca como sustituto de seguridad de API**.
12. Interceptor para autenticación/errores/correlación cuando corresponda; evitar capturar todo y ocultar errores.
13. Manejo de tokens seguro según la arquitectura de autenticación; no guardar secretos de servidor ni credenciales sensibles en bundle o `localStorage` por conveniencia.
14. Accesibilidad desde los componentes base, test de teclado y contraste.
15. Usar un design system sencillo y coherente, con tokens para white label; no repetir colores en línea por cada tenant.
16. Tests de componentes y flujos críticos, especialmente formularios, estados y permisos visibles.
17. No activar SSR por moda: la aplicación privada puede ser SPA. Una landing pública SEO puede incorporarlo separadamente si aporta valor.
18. Documentar cómo ejecutar, probar y construir el frontend.

**Regla específica de versión:** las APIs y defaults de Angular evolucionan (por ejemplo, la configuración por defecto de detección de cambios). Consultar documentación oficial de la versión instalada, no copiar patrones obsoletos.

---

## 10. Buenas prácticas NestJS (obligatorias)

1. **Arquitectura de monolito modular**, con límites claros por dominio. Evitar microservicios inicialmente.
2. Módulos orientativos: `auth`, `tenants`, `memberships`, `customers`, `sites`, `equipment`, `work-orders`, `visits`, `maintenance`, `reports`, `audit`.
3. **Controller:** protocolo HTTP, DTO, respuesta y delegación. **Service/use-case:** reglas de negocio. **Repository/data access:** persistencia y queries explícitamente tenant-scoped.
4. DTOs separados de entidades persistidas; validar toda entrada con un mecanismo documentado (`ValidationPipe` con `whitelist`, `forbidNonWhitelisted`, `transform` según necesidad; o schemas equivalentes en la frontera).
5. Validar variables de entorno al iniciar, fallar temprano si faltan valores críticos; secretos por variables seguras, no en git.
6. Autenticación sólida con estrategia mantenible (proveedor gestionado compatible o implementación Nest correctamente auditada). Si es propia, incluir hashing adaptativo, verificación/recuperación, sesión/refresh rotables, revocación, rate limiting y cookies seguras según diseño.
7. Autorización **deny-by-default** con guards/policies y **verificación a nivel de recurso** en casos de uso. Documentar matriz de permisos.
8. Configurar CORS mínimo, CSRF cuando corresponda a cookies, cabeceras HTTP seguras, límites de payload y protección contra abuso.
9. Exponer versión de API (p. ej. `/api/v1`) y contrato OpenAPI; errores consistentes sin filtrar detalles internos.
10. Logging estructurado con request ID, tenant verificado y actor cuando aplique; redactar PII y secretos. Auditoría de cambios sensibles independiente de logs efímeros.
11. Operaciones multi-entidad dentro de **transacciones**; integridad referencial y control de concurrencia al cambiar estados, asignar visitas y aceptar presupuestos.
12. Usar parámetros/ORM contra SQL injection; no aceptar campos de ordenamiento o filtros arbitrarios sin allowlist.
13. Paginación con límites, filtros seguros e índices apropiados. No devolver todo el universo de datos.
14. Fechas en UTC para instantes; almacenar zona horaria de tenant y distinguir fecha local de instante real. Montos con decimal exacto.
15. Evitar circular dependencies, servicios gigantes, providers globales innecesarios y estado mutable compartido entre requests.
16. Consultas por tenant siempre verificadas; jobs futuros también necesitan contexto autorizado. Tests negativos cross-tenant obligatorios.
17. Pruebas unitarias del dominio, integración contra PostgreSQL y E2E de seguridad/API.
18. No implementar «soft delete» automáticamente en todo: definir qué entidades requieren historial, restauración y retención; modelar activación/inactivación por caso.
19. Preparar health check, manejo de apagado ordenado y timeouts en integraciones externas.
20. No introducir cron jobs críticos en un servicio gratuito que puede dormirse; usar un scheduler confiable cuando la función exista.

---

## 11. PostgreSQL: normalización, integridad y consultas seguras

### 11.1. Principios

**Diseñar al menos en Tercera Forma Normal (3FN)** cuando sea razonable:

- **1FN:** atributos atómicos; evitar listas separadas por comas y arrays que sustituyen relaciones esenciales.
- **2FN:** cada atributo no clave depende de la clave completa; evitar mezclas de atributos de órdenes, clientes y equipos.
- **3FN:** cada atributo no clave depende de la clave y no transitivamente de otra entidad; dirección del cliente en `sites`, no copiada como fuente de verdad en cada orden.
- Evitar tablas universales y columnas `jsonb` para relaciones centrales; usar `jsonb` solo en datos realmente flexibles y documentados.
- Las **excepciones a normalización** deben responder a un requerimiento real: snapshots históricos, optimización demostrada o auditoría; documentar por qué.

### 11.2. Modelo lógico inicial (orientativo, no migraciones finales)

```text
users (id, email, ...)
tenants (id, name, slug, status, timezone, ...)
tenant_settings (tenant_id PK/FK, logo_object_key?, primary_color, contact_*, ...)
tenant_memberships (tenant_id, user_id, role, status, ...)

customers (id, tenant_id, type, display_name, contact_*, ...)
customer_sites (id, tenant_id, customer_id, name?, address_*, ...)
equipment (id, tenant_id, customer_site_id, type, brand?, model?, serial_number?, ...)

work_orders (id, tenant_id, customer_id, customer_site_id, equipment_id?,
             status, service_type, priority, description, created_by, ...)
visits (id, tenant_id, work_order_id, scheduled_start?, scheduled_end?,
        assigned_technician_membership_id?, status, ...)
work_order_checklist_items (id, tenant_id, work_order_id, text, completed_at?, ...)
work_order_events (id, tenant_id, work_order_id, actor_user_id, event_type, occurred_at, ...)
maintenance_plans (id, tenant_id, equipment_id, next_due_on, interval?, status, ...)
maintenance_contacts (id, tenant_id, maintenance_plan_id, channel, outcome, contacted_at, ...)

# Evolución:
quotes (id, tenant_id, work_order_id, version, status, valid_until, currency, ...)
quote_items (id, tenant_id, quote_id, description_snapshot, quantity, unit_price, ...)
quote_approvals (id, tenant_id, quote_id, decision, decided_at, ...)
file_assets (id, tenant_id, owner_type, owner_id, storage_key, mime_type, ...)
audit_events (id, tenant_id?, actor_user_id?, action, target_type, target_id, ...)
```

**Advertencia:** `owner_type`/`owner_id` polimórficos no ofrecen FK convencional; preferir tablas de relación explícitas cuando sea práctico. Este dibujo es conceptual: el diseño final debe establecer claves, restricciones, cascadas y controles de acceso.

### 11.3. Reglas concretas de integridad

- IDs estables no adivinables cuando se exponen (UUID/ULID según decisión documentada). No confundir opacidad con autorización.
- PK, FK, `NOT NULL`, `UNIQUE` y `CHECK` para invariantes verificables por SQL.
- Índices compuestos para consultas frecuentes: por ejemplo `(tenant_id, status, scheduled_start)` según el modelo final, no agregar índices de forma indiscriminada.
- Unicidad contextual: `tenants.slug` único; membresía única `(tenant_id, user_id)`; número legible de orden único **por tenant** si se implementa.
- Evitar FK cruzadas usando **FK compuestas que incluyen `tenant_id`** donde aporte integridad, o un mecanismo equivalente probado. Verificar que la combinación realmente exista en la tabla referenciada.
- `equipment` pertenece a una sede; la sede pertenece al cliente; todas las relaciones deben comprobar pertenencia al mismo tenant.
- `timestamptz` para instantes; `date` para fechas civiles como vencimientos cuando no hay hora exacta.
- Tipos `numeric/decimal` para dinero y cantidades de facturación; nunca `float` para valores monetarios.
- `created_at` y `updated_at` donde sean necesarios; actor de cambios sensibles en auditoría.
- No eliminar físicamente órdenes cerradas que deban permanecer como historial; definir política de retención y anonimización apropiada.
- Escribir **migraciones versionadas**, revisadas y reproducibles. No editar una migración ya aplicada en entornos compartidos; crear una nueva.
- Datos de demo y seeds claramente separados de datos reales.

### 11.4. Consultas y rendimiento

- Filtrar por tenant desde el inicio de la query; nunca traer datos globales para filtrar en memoria.
- Seleccionar solo columnas necesarias; evitar N+1, joins irreflexivos o `include` masivos del ORM.
- Utilizar `EXPLAIN ANALYZE` ante lentitud real; diseñar índices según queries observadas.
- Paginar listados y limitar tamaño de exportaciones/adjuntos.
- Evitar condiciones de carrera: transacción, constraints y actualizaciones condicionales / optimistic locking cuando corresponda.
- Evaluar recuperación ante fallas, backups y restauraciones **antes de almacenar datos reales de clientes**.

---

## 12. API: convenciones de diseño

Ejemplos conceptuales, sujetos al esquema final:

```http
POST   /api/v1/auth/login
GET    /api/v1/me
GET    /api/v1/tenants/current
PATCH  /api/v1/tenants/current/settings
GET    /api/v1/customers?search=&page=
POST   /api/v1/customers
GET    /api/v1/customers/:id
POST   /api/v1/customers/:id/sites
GET    /api/v1/equipment?siteId=
POST   /api/v1/equipment
GET    /api/v1/work-orders?status=&from=&to=
POST   /api/v1/work-orders
GET    /api/v1/work-orders/:id
POST   /api/v1/work-orders/:id/transitions
GET    /api/v1/visits/my-upcoming
POST   /api/v1/visits/:id/checklist
GET    /api/v1/maintenance/due
```

Criterios:

- Recursos, métodos y códigos HTTP coherentes.
- DTOs con validación y contratos documentados en OpenAPI.
- Fechas ISO 8601, UTC cuando representan instantes; comunicar zona local para calendario.
- Errores consistentes con código, mensaje seguro, campos inválidos y request ID.
- Un recurso inexistente en el tenant actual no debe revelar que existe en otro.
- Operaciones no idempotentes críticas deben tener protección contra reintentos/duplicados cuando aplique.
- Contratos paginados estables y consistentes.
- No colocar datos sensibles en query strings ni URLs compartibles.

---

## 13. Seguridad, privacidad y confiabilidad

### 13.1. Modelo de amenazas inicial

Considerar explícitamente:

- Usuario manipulando slug, encabezados, rutas o IDs para consultar otra empresa.
- Técnico intentando cambiar una orden no asignada.
- Cliente intentando reutilizar un enlace de aprobación expirado o adivinar otro.
- Escalada de privilegios mediante cambios de rol en request.
- Archivos maliciosos, imágenes enormes, URLs firmadas filtradas y acceso cruzado a fotografías.
- Fuerza bruta de login, credenciales robadas, sesiones antiguas, CSRF si se usan cookies.
- Contenido HTML/Markdown de notas de trabajo usado para XSS en UI o PDF.
- Empresa consumiendo recursos compartidos de manera desproporcionada.
- IA incorporando información inventada o exponiendo datos de otro tenant en el futuro.

### 13.2. Controles mínimos

- HTTPS en despliegue, CORS restringido, configuración de cookies y sesiones consistente.
- Validación de entrada y salida; protección XSS al renderizar contenido de usuario.
- Autorización por contexto verificado, controles tenant-scoped y tests de aislamiento.
- Rate limiting en autenticación, endpoints públicos y operaciones de alto costo.
- Contraseñas nunca en texto plano; credenciales de integración cifradas o protegidas adecuadamente.
- Enlaces públicos con tokens criptográficamente seguros, expiración, revocación y alcance mínimo.
- Auditoría de acciones sensibles; acceso de soporte limitado.
- Archivos privados en almacenamiento duradero con permisos apropiados; no servirlos como públicos porque su nombre sea difícil de adivinar.
- Datos personales mínimos, política de retención/exportación/eliminación a definir con asesoramiento según normativa vigente.
- Backups verificados y procedimiento de recuperación antes de uso comercial real.
- Dependencias actualizadas de forma controlada y revisión de vulnerabilidades.

### 13.3. Alcance legal y responsabilidades

No vender el producto como herramienta de facturación fiscal ni de cumplimiento normativo hasta implementar y revisar dichos requisitos. Para operaciones con datos de personas en Argentina, revisar con asesoramiento adecuado las obligaciones aplicables de protección de datos, contratos, retención y consentimientos. La documentación técnica **no constituye asesoramiento legal**.

---

## 14. Despliegue gratuito: estrategia, límites y evolución

**Objetivo:** trabajar a costo cero en desarrollo y demos, **no** prometer disponibilidad comercial con infraestructura gratuita.

### 14.1. Desarrollo local

- PostgreSQL en Docker Compose con volumen persistente local.
- NestJS ejecutable localmente o en contenedor, con hot reload según entorno.
- Angular local con proxy a API.
- `.env.example` completo sin credenciales, y secretos reales fuera del repositorio.
- Scripts de `setup`, `db:migrate`, `db:seed`, `dev`, `test`, `lint` y `build` documentados.

### 14.2. Demo pública

- Angular estático en Cloudflare Pages o equivalente.
- NestJS Docker en Render Free o equivalente; explicar que puede suspenderse por inactividad y tardar en responder.
- PostgreSQL Neon Free; verificar límites actuales antes de desplegar.
- **No guardar fotos/adjuntos en el filesystem efímero de Render**. Usar proveedor de almacenamiento de objetos con control de acceso o posponer adjuntos públicos hasta tener uno.
- Las tareas programadas importantes no deben depender de que el contenedor gratuito esté despierto.
- Mostrar aviso interno de «entorno de demostración» si corresponde y usar datos ficticios.

### 14.3. Paso a producción con clientes reales

Antes de aceptar uso operativo cotidiano:

1. Infraestructura con disponibilidad adecuada, monitoreo y alertas.
2. Backups automáticos, retención documentada y prueba de restauración.
3. Almacenamiento privado duradero para archivos.
4. Gestión confiable de correos y tareas programadas.
5. Revisión de seguridad, términos del servicio, privacidad y soporte.
6. Evaluación de cuotas, gastos por tenant y precio sostenible.
7. Plan de migración y rollback probado.

---

## 15. Estrategia de pruebas y definición de terminado

### 15.1. Pirámide de pruebas

**Unitarias**: reglas de estado de orden, validaciones de negocio, próximos mantenimientos, permisos puros y cálculos decimales.

**Integración**: repositorios contra PostgreSQL real de tests, transacciones, restricciones, migraciones, autenticación y controles RLS si se utilizan.

**E2E API**: registro/alta de empresa, creación de cliente/equipo, ejecución/cierre de orden y errores de autorización.

**E2E UI**: flujo propietario y técnico en escritorio y viewport móvil, teclado y estados de error.

### 15.2. Casos de seguridad imprescindibles

1. Usuario de tenant A no puede listar, ver, editar ni borrar clientes de tenant B.
2. Una orden de A no puede asociarse con un equipo de B.
3. Técnico de A no puede editar una orden de otro técnico sin permiso.
4. Cambiar `tenant_id`, slug o URL desde DevTools no otorga acceso.
5. Si se habilita RLS, probar con el **mismo rol de DB y pooling del runtime**, alternando tenants entre conexiones reutilizadas.
6. Un cliente no puede ver informes no compartidos ni aprobar presupuestos ajenos.
7. Un token vencido/revocado no sigue autorizando operaciones.
8. Operaciones duplicadas o concurrentes no generan transiciones imposibles.

### 15.3. Criterios de aceptación del primer flujo vertical

```gherkin
Dado que soy propietario de la empresa ClimaSur
Y tengo un cliente con una sede y un equipo registrado
Cuando creo una orden y la asigno a un técnico de ClimaSur
Entonces el técnico la visualiza en su lista de visitas
Y puede completar el checklist y registrar el resultado
Y el historial del equipo incluye esa intervención
Y puedo crear la próxima fecha sugerida de mantenimiento
```

```gherkin
Dado que existen ClimaSur y TecnoFix con datos independientes
Y estoy autenticado como usuario de ClimaSur
Cuando solicito un recurso que pertenece a TecnoFix
Entonces la API no revela su contenido
Y tampoco permite modificarlo ni vincularlo a recursos de ClimaSur
```

```gherkin
Dado que estoy usando la vista móvil como técnico
Cuando una operación falla por conectividad
Entonces veo un mensaje claro y una opción segura de reintento
Y no se muestra una confirmación falsa de guardado
```

### 15.4. Definition of Done (DoD)

Una tarea está terminada solo si:

- Se cumple el objetivo de negocio y los criterios de aceptación.
- Hay validación del lado del servidor y autorización cuando aplica.
- Se evaluó aislamiento de tenant, tratamiento de errores y concurrencia.
- Diseño responsive, accesible y coherente con design system.
- Código tipado, sin duplicación injustificada y con nombres expresivos.
- Migraciones y constraints cuando cambia persistencia.
- Tests relevantes escritos y ejecutados; lint y build verificados.
- Documentación/contrato actualizado cuando corresponde.
- No se comprometieron secretos ni se introdujeron servicios pagos por sorpresa.

---

## 16. Plan de implementación incremental sugerido

### Hito 0 — Descubrimiento y definición

- Realizar entrevistas exploratorias a 5–10 pequeños negocios de climatización, si es posible.
- Construir mapa de flujo real y glosario del rubro.
- Bocetar pantallas del dueño y técnico; verificar terminología y prioridades.
- Registrar hipótesis sin presentarlas como hechos.

**Entregable:** problemas priorizados, diagrama de flujo y prototipo simple.

### Hito 1 — Fundaciones técnicas

- Inicializar monorepo Angular/NestJS/TypeScript estricto.
- Docker Compose PostgreSQL; migraciones; CI mínima.
- Diseño de tenant, membresías y autorización; contrato OpenAPI.
- Login seguro y empresa de prueba; design tokens white label.
- Pruebas automáticas básicas y aislamiento multi-tenant.

**Entregable:** dos empresas de prueba independientes con branding distinto y sesión funcional.

### Hito 2 — Clientes, sedes y equipos

- CRUD con validación y seguridad, búsquedas y pantallas responsive.
- Historial inicialmente vacío del equipo.
- Datos demo realistas de equipos de climatización.

**Entregable:** crear y consultar un equipo correctamente asociado a cliente y sede.

### Hito 3 — Órdenes y técnicos

- Alta de orden, asignación, agenda simple y transiciones.
- Vista mobile-first del técnico, checklist y cierre.
- Historial/eventos y pruebas de permisos.

**Entregable:** flujo vertical completo desde orden hasta intervención cerrada.

### Hito 4 — Próximo mantenimiento y dashboard

- Fecha recomendada y seguimiento por equipo.
- Dashboard de órdenes, tareas pendientes y mantenimientos próximos.
- Usabilidad, estados vacíos, rendimiento y acceso móvil.

**Entregable:** MVP demostrable con propuesta de valor central.

### Hito 5 — Validación comercial y mejora

- Probar demo con empresas; observar tareas reales y objeciones.
- Registrar qué parte ahorrarían tiempo o pagarían por usar.
- Priorizar presupuestos, QR, PDF o WhatsApp manual según evidencia.

**Entregable:** decisiones basadas en usuarios, no supuestos.

---

## 17. Ejemplos de historias de usuario prioritarias

### HU-01 — Marca blanca

**Como** propietario, **quiero** configurar nombre, logo y color principal **para** que la aplicación represente a mi empresa.

**Aceptación:** valores persistidos por tenant; color legible; otro tenant no ve ni puede modificar mi configuración; ausencia de logo no rompe UI.

### HU-02 — Registrar un equipo

**Como** coordinador, **quiero** asociar un equipo a la sede de un cliente **para** consultar su historial al recibir una nueva solicitud.

**Aceptación:** no requiere número de serie; relaciones válidas en el mismo tenant; campos obligatorios mínimos; búsqueda por cliente/sede/equipo.

### HU-03 — Trabajo móvil

**Como** técnico, **quiero** ver solo mis visitas y completar un checklist en el celular **para** cerrar el trabajo sin volver a la oficina.

**Aceptación:** controles táctiles accesibles; permiso solo en mis órdenes; guardado con confirmación real; error de red recuperable.

### HU-04 — Próxima oportunidad

**Como** propietario, **quiero** registrar y visualizar próximas revisiones **para** recordar cuándo contactar a mis clientes.

**Aceptación:** fecha asociada a equipo; visible en dashboard; una visita nueva no altera intervenciones históricas; sin mensajes automáticos no solicitados.

### HU-05 — Aislamiento

**Como** empresa usuaria, **quiero** que mis clientes, equipos e intervenciones sean privados **para** confiar en la plataforma.

**Aceptación:** todas las rutas y relaciones validan pertenencia y permisos; tests negativos pasan incluso modificando IDs y rutas.

---

## 18. Riesgos abiertos y decisiones pendientes

Los siguientes puntos **no están resueltos** y no deben convertirse en requisitos definitivos sin análisis:

1. ¿Qué problema específico duele más a empresas reales: coordinación, presupuestos, historial o recurrencia?
2. ¿Qué campos necesita realmente una ficha de equipo según trabajo residencial vs. comercial?
3. ¿Cómo se gestionan las órdenes con varios equipos y múltiples visitas? MVP admite simplificación documentada; el modelo debe prever extensión.
4. ¿Cómo se resuelven solapamientos de agenda y horarios de atención?
5. ¿Qué nivel de detalle de checklist es obligatorio y qué varía por tipo de servicio?
6. ¿Conviene login propio o autenticación gestionada? Evaluar seguridad, costos, mantenimiento y compatibilidad con arquitectura.
7. ¿Se utilizará Prisma u otra solución? Resolver una vez verificada la versión, migraciones y el mecanismo de aislamiento/RLS.
8. ¿Cuál es el proveedor definitivo de archivos y cómo se gestiona el acceso privado?
9. ¿Cómo será el onboarding de empresas y la invitación al personal?
10. ¿Qué datos del cliente final son imprescindibles y cuál es su ciclo de retención?
11. ¿Se requieren mensajes por WhatsApp y con qué consentimiento? No asumir que enviar mensajes automáticos es gratis.
12. ¿Qué flujo concreto justificaría IA, y cómo validar costos, privacidad y calidad antes de ofrecerlo?
13. ¿Qué precio y modelo comercial valida el mercado? Ninguno está aprobado todavía.

### 18.1. Registro de decisiones de arquitectura (ADR)

Para decisiones relevantes crear `docs/adr/NNN-titulo.md` con:

- Contexto / problema.
- Alternativas consideradas.
- Decisión.
- Consecuencias y riesgos.
- Fecha y estado (propuesta / aceptada / reemplazada).

**Decisiones inicialmente aceptadas:** SaaS multi-tenant, marca blanca por configuración, Angular, NestJS, PostgreSQL, Docker, enfoque inicial en climatización y despliegue gratuito para demos.  
**Decisiones propuestas pero revisables:** ORM Prisma, proveedor de auth, storage y servicio de despliegue específico.

---

## 19. Investigación del negocio: pauta para IA y equipo

Al tomar decisiones de producto, imaginá un día laboral real:

- El coordinador recibe varios WhatsApp mientras un técnico se retrasa.
- Un cliente describe mal el equipo y el técnico encuentra otro modelo al llegar.
- Una persona debe reprogramar porque el cliente no está.
- Un trabajo requiere autorización para comprar un repuesto.
- El técnico dispone de pocos minutos para completar el informe.
- El dueño quiere conocer qué trabajos se cerraron y a quién conviene llamar por mantenimiento.
- Una empresa chica no quiere pagar ni aprender un ERP complejo.

No asumir que esas situaciones son universales: **confirmarlas mediante entrevistas**.

Preguntas para validación:

1. ¿Cómo registran hoy una solicitud y una visita?
2. ¿Cuánto tardan en preparar un presupuesto y documentar el trabajo?
3. ¿Cómo identifica el técnico qué se hizo anteriormente en un equipo?
4. ¿Qué datos faltan habitualmente cuando llega a una visita?
5. ¿Cómo recuerdan y ofrecen mantenimientos periódicos?
6. ¿Qué soluciones ya pagan y por qué siguen utilizándolas?
7. ¿Qué problema se presenta al contratar o sumar otro técnico?
8. ¿Aceptarían usar un prototipo real? ¿Pagarían por resolver un problema específico?

El resultado debe ser un **backlog priorizado por valor, frecuencia y costo de construcción**, no una lista ilimitada de features.

---

## 20. Guía de interacción: qué debe responder un agente ante una tarea

**Formato sugerido** (adaptar según complejidad):

1. **Entendimiento:** tarea, usuario objetivo y problema de negocio.
2. **Plan breve:** componentes, endpoints, tablas/relaciones y flujo UX afectado.
3. **Riesgos:** seguridad, tenant, datos, compatibilidad y costos.
4. **Implementación:** cambios mínimos coherentes con arquitectura existente.
5. **Validación:** comandos y pruebas ejecutadas, errores si los hubo.
6. **Resultado:** qué puede hacer el usuario y qué queda fuera.

Si se pide «creá la pantalla de órdenes», no responder solo con HTML atractivo: revisar estados, filtros, permisos, vacío, error de red, mobile y API. Si se pide «agregá una tabla», revisar cardinalidad, claves externas, 3FN, índices, migración y aislamiento. Si se pide «implementá IA», primero identificar qué tarea manual mejora, cómo se evalúa y cómo se controla el costo.

**No cambiar el alcance silenciosamente.** Documentar decisiones e incertidumbres y elegir la solución más simple que preserve seguridad y valor.

---

## 21. Referencias oficiales para verificar antes de codificar

- Angular Style Guide: https://angular.dev/style-guide
- Angular: desarrollo asistido por IA y recomendaciones vigentes: https://angular.dev/ai/develop-with-ai
- Angular Signals y RxJS: https://angular.dev/guide/signals y https://angular.dev/guide/signals/rxjs-interop
- NestJS: validación: https://docs.nestjs.com/application/validation
- NestJS: autorización: https://docs.nestjs.com/security/authorization
- NestJS: OpenAPI: https://docs.nestjs.com/openapi/introduction
- OWASP Multi-Tenant Security: https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html
- OWASP Cheat Sheets: https://cheatsheetseries.owasp.org/
- PostgreSQL RLS: https://www.postgresql.org/docs/current/ddl-rowsecurity.html
- Prisma: documentación actual: https://www.prisma.io/docs
- Render Free: https://render.com/docs/free
- Neon Free: https://neon.com/pricing
- Cloudflare Pages: https://developers.cloudflare.com/pages/
- Cloudflare R2: https://developers.cloudflare.com/r2/
- WCAG 2.2: https://www.w3.org/TR/WCAG22/

**Estas fuentes sirven para actualizar decisiones; no son una invitación a instalar cada tecnología o patrón mencionado.** Confirmar límites y precios actuales antes de comprometer un despliegue.

---

## 22. Primer pedido sugerido a una IA de programación

> Leé `CICLO_ESPECIFICACION_MAESTRA.md` completo. No programes todavía todas las funcionalidades. Primero proponé un plan técnico para el **Hito 1**, con estructura mínima del monorepo, versión y compatibilidad de Angular/NestJS/Node, estrategia de autenticación, aislamiento multi-tenant, ORM, migraciones, Docker Compose, tests y design tokens white label. Señalá decisiones pendientes y riesgos concretos; luego implementá el primer incremento vertical probado, sin agregar servicios pagos ni features fuera de alcance.

---

**Regla final del proyecto:** la calidad no se mide por cantidad de archivos, patrones, gráficos o líneas de código. Se mide por cuánto simplifica el trabajo del negocio, la seguridad de sus datos, la claridad de la interfaz, la solidez de las reglas y la posibilidad de mantener y vender el producto responsablemente.
