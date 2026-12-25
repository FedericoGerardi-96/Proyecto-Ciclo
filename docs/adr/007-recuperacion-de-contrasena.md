# ADR-007 — Recuperación de contraseña por email

- **Estado:** propuesta (implementada; falta elegir el proveedor de email) · **Fecha:** 24/12/2026

## Contexto
El MVP pide «recuperación de acceso» (especificación §4.1) y ADR-003 la dejó pendiente porque no hay proveedor de email. Sumar un servicio externo necesita una decisión aparte, pero el flujo se puede construir y probar sin él.

## Decisión

| Aspecto | Decisión |
| --- | --- |
| Token | 32 bytes aleatorios (base64url). En `password_resets` solo el SHA-256. |
| Enlace | `/contrasena#<token>`: va en el fragmento, así que no llega al servidor web, ni a los logs ni al `Referer` (igual que ADR-006). El dominio sale de `WEB_URL`, nunca del header `Host`. |
| Vencimiento | Una hora y un solo uso. Al usarlo se borran también los demás enlaces de la cuenta. |
| Enumeración | `POST /auth/password/forgot` responde `202` exista o no la cuenta, sin esperar la consulta ni el envío: ni la respuesta ni su demora revelan qué emails están registrados. |
| Abuso | Límite estricto por IP, y hasta 3 enlaces vigentes por cuenta. Pedir otro no anula los anteriores: si lo hiciera, cualquiera podría impedir que la persona recupere su cuenta. |
| Al cambiarla | En la misma transacción se cierran todas las sesiones de la cuenta. No inicia sesión sola: hay que ingresar con la contraseña nueva. Se manda un aviso del cambio. |
| Email | Los módulos conocen solo `Mailer`. En desarrollo y tests es una **SIMULACIÓN** que muestra el mensaje en la consola de la API. En producción, sin proveedor, el pedido responde `503` y la pantalla lo dice. |

## Alternativas
- **Que el propietario genere el enlace para su personal**, como en las invitaciones: no resuelve el caso del propietario y le daría a una persona el acceso a la cuenta de otra, que puede pertenecer a varias empresas.
- **Código de 6 dígitos:** más cómodo en el celular, pero necesita contar intentos por cuenta y se puede adivinar.

## Pendiente
- **Elegir el proveedor de email** e implementar `Mailer` con él. Hasta entonces la recuperación no funciona en producción.
- Un envío que falla queda en los logs (sin email ni enlace) y no se reintenta: la persona puede pedir otro.

## Riesgo
Quien controla el email de una persona puede cambiarle la contraseña. Es inherente a este mecanismo; el aviso y el cierre de sesiones ayudan a notarlo.
