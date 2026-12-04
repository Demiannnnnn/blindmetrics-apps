# TASK-TV-01 — Vectores de prueba comunes (RUT/IVA) del ecosistema

**Estado:** ⬜ pendiente · **Prioridad:** P1 · **Depende de:** — · **Origen:** ADR-0008 §5 (`ecosistema-arquitectura`, 2026-12-04)

## Contexto

Al 2026-12-04 existen 8 implementaciones de RUT en 8 repos (TypeScript y Rust) y varias de IVA. Sin casos comunes,
los bordes no cuadran entre productos (p. ej. el `org_rut` canónico de identidad contra el RUT de la empresa en
cada producto). `ecosistema-arquitectura` publica los vectores en `vectores/cl/` (generados con aritmética exacta).

Implementación en este repo: `telemetry-crypto-core/src/rut.rs` (Rust) y `admin-client/src/lib/rut.ts` (TypeScript).

## Qué hacer (`RF-*`)

1. **RF-01 — Fixtures:** copiar `rut.json` desde `ecosistema-arquitectura/vectores/cl/` a `telemetry-crypto-core/tests/fixtures/vectores/cl/` y `admin-client/src/test/fixtures/vectores/cl/` **sin
   modificarlos**, con un `README.md` de una línea: "copia de ecosistema-arquitectura/vectores/cl; no editar".
2. **RF-02 — Test:** un test que recorra **todos** los casos: `valid` y, si es válido, la forma `canonical`
   (para IVA: `iva`, `total`, `neto`, `neto_linea`). El test informa el caso que falla.
3. **RF-03 — Corregir la implementación** hasta pasar todos los casos. Si un vector parece
   incorrecto, **no** se cambia aquí: se reporta para corregirlo en `ecosistema-arquitectura`.

## Tests congelados

Los archivos copiados en `telemetry-crypto-core/tests/fixtures/vectores/cl/` y `admin-client/src/test/fixtures/vectores/cl/` son congelados: el implementador no puede editarlos ni excluir casos.

## Criterios de aceptación

- El test de vectores existe, recorre todos los casos y pasa (`cargo test -p telemetry-crypto-core && (cd admin-client && npm test)`).
- Ningún test existente se borra ni se debilita.

## Reporte

_(lo completa el implementador)_
