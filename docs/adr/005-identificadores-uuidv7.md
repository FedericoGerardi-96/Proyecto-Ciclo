# ADR-005 — Identificadores UUIDv7

- **Estado:** aceptada · **Fecha:** 29/11/2026

## Contexto
Los IDs se exponen en URLs y respuestas; no deben ser enumerables. A la vez, claves totalmente aleatorias (UUIDv4) fragmentan los índices B-tree.

## Decisión
UUIDv7 generados por Prisma (`@default(uuid(7))`), almacenados como `uuid` nativo. Son opacos para el usuario y ordenados por tiempo para el índice.

**Opacidad no es autorización:** cada acceso sigue verificando tenant y permisos. Para enlaces públicos (presupuestos, QR) se usarán tokens aleatorios separados, revocables y con expiración, nunca el ID de la entidad.

## Consecuencias
- Un UUIDv7 revela aproximadamente su fecha de creación; aceptable para entidades internas.
- Números legibles de orden (p. ej. `#1042`) serán un campo aparte, único por tenant.
