# Recuperar la contraseña: plan

> Estado: **hecho, sin proveedor de email** (24/12/2026) · Anterior: [Hito 4](hito-4-mantenimiento-y-dashboard.md)
> Incremento aparte para completar el MVP (especificación §4.1: «recuperación de acceso»). Decisión técnica: [ADR-007](../adr/007-recuperacion-de-contrasena.md).

## Objetivo del usuario
Quien olvidó su contraseña toca «Olvidé mi contraseña» en el login, recibe un enlace por email, elige otra y vuelve a entrar, sin pedirle ayuda a nadie.

## Qué se hizo
- **API:** `POST /auth/password/forgot` y `POST /auth/password/reset`, y la migración `20261224120000_password_resets`.
- **Email:** módulo `mail`, con una simulación para desarrollo. `WEB_URL` es una variable nueva, obligatoria en producción.
- **Web:** `/recuperar`, `/contrasena#<token>` y el aviso en el login después del cambio. No hay diseño de Claude Design: se armó con los componentes existentes.
- **Slugs reservados:** `recuperar` y `contrasena`, para que ninguna empresa tape esas rutas.

## Cómo probarlo en desarrollo
1. `pnpm db:migrate`, y después `pnpm dev:api` y `pnpm dev:web`.
2. En el login, «Olvidé mi contraseña» con una cuenta demo.
3. El enlace aparece en la consola de la API, rotulado «Email (SIMULACIÓN)».

## Pruebas
- Integración (`password-reset.int-spec.ts`): enlace vencido, usado, inventado y usado dos veces a la vez; cierre de sesiones sin tocar las de otra cuenta; misma respuesta exista o no el email; tope de enlaces; falta de proveedor.
- Playwright (`password-reset.spec.ts`): el recorrido completo desde el celular, con axe en cada pantalla.

## Falta
- Elegir el proveedor de email. Sin eso, en producción la pantalla avisa que no se pueden mandar emails.
