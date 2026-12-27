# Logo de cada empresa y accesibilidad: plan

> Estado: **hecho; falta la prueba con un lector de pantalla real** (27/12/2026) · Anterior: [Recuperar la contraseña](recuperar-contrasena.md)
> Decisión técnica: [ADR-008](../adr/008-logo-en-la-base.md). Publicar la demo queda para más adelante.

## Objetivo del usuario
La propietaria sube el logo y todo su equipo lo ve en el encabezado. Y Ciclo se puede usar con zoom, con teclado y con lector de pantalla.

## Logo
- **API:** `GET`, `PUT` y `DELETE /tenants/current/logo`, `logoVersion` en `GET /tenants/current` y la migración `20261227120000_tenant_logos`.
- **Web:** sección «Logo» en Configuración de marca. Se guarda apenas se elige, aparte del formulario. No hay diseño de Claude Design: se armó con los componentes existentes.

## Accesibilidad: qué se encontró y se corrigió
- **Zoom al 400 % (320 px de ancho):** la barra inferior del celular no entraba y obligaba a mover la página de costado.
- **Pantallas muy bajas** (zoom, celular acostado o teclado abierto): las barras fijas tapaban buena parte del contenido. Ahora se mueven con la página (variante `short` en `styles.css`).
- **Título de la pestaña:** al entrar directo a una sección decía solo el nombre de la empresa. Ahora dice la sección y la empresa.
- **Cambio de pantalla:** el foco se perdía y un lector de pantalla no se enteraba. Ahora el foco pasa al contenido y se anuncia la pantalla. Filtrar o buscar no mueve el foco.
- **Teclado:** «Ir al contenido» es lo primero que aparece con Tab y saltea el menú.

## Pruebas
- Integración (`logo.int-spec.ts`): roles, aislamiento entre empresas, archivos que no son imágenes y límites de peso y de medidas.
- Playwright: `logo.spec.ts` (subir, ver como técnico, otra empresa no lo ve, quitar) y `zoom-and-navigation.spec.ts` (las pantallas al 200 % y al 400 %; título, foco y aviso).

## Falta
- Una persona tiene que recorrerlo con un lector de pantalla real (NVDA en Windows, TalkBack en Android). Las pruebas miran los nombres, el foco y los avisos, no cómo suena.
