# TASK-PORT-02 — Aislar RUT/RUN en `jurisdiction/cl` detrás de `NationalId`

**Estado:** ⬜ pendiente · **Prioridad:** P1 · **Depende de:** PORT-01 · **Esfuerzo:** M

## Contexto
Auditoría: [`docs/md/portabilidad-auditoria.md`](../../docs/md/portabilidad-auditoria.md) §2. El RUT/RUN chileno
es el concepto más acoplado del repositorio (10 archivos de producción con validación/formato activo y 36 con
campos/etiquetas). El objetivo es concentrar el algoritmo módulo 11 y su formato en un solo módulo por lenguaje
(`jurisdiction/cl/rut`) y exponerlo al resto del código vía una interfaz/tipo neutral `NationalId` (`PORT-01`, `PORT-02`).

## Qué hacer
1. **`telemetry-crypto-core` (Rust):**
   - Crear el módulo `src/jurisdiction/mod.rs` (enum `Jurisdiction { Cl }` y tipo/trait neutral `NationalId` con
     `parse`, `canonical_format`, `raw_digits` para política de PIN).
   - Mover la lógica chilena de `src/rut.rs` a `src/jurisdiction/cl/rut.rs` y mantener `pub use jurisdiction::cl::rut;`
     en `src/lib.rs` (compatibilidad con llamadores y tests existentes).
   - Actualizar `src/pin.rs` para recibir un `NationalId` (o extraer `raw_digits` vía `jurisdiction`) en lugar de
     llamar directamente a `Rut::parse`, conservando la firma pública actual `validate_pin(pin, worker_run)` o
     delegando a una función neutral `validate_pin_with_id`.
   - En `src/attendance.rs`, delegar la validación de `worker_run` y `employer_rut` en `CanonicalMark::validate`
     al validador de `NationalId` de la jurisdicción activa, **sin cambiar el orden ni nombres de campos JSON v1**
     (el vector compartido `tests/vectors/attendance-mark-v1.json` debe seguir pasando byte a byte).
   - En `admin-client/src-tauri/src/commands/employer.rs` y `workers.rs`, consumir el validador neutral de
     `telemetry_crypto_core::jurisdiction` en lugar de acoplar directamente a `rut::parse`.
2. **`admin-client` (TypeScript):**
   - Crear `src/jurisdiction/nationalId.ts` (interfaz neutral `NationalIdAdapter`: `parse`, `validate`, `format`,
     `formatLive`, `searchDigits`, `label`, `placeholder`) y mover la implementación chilena de `src/lib/rut.ts` a
     `src/jurisdiction/cl/rut.ts`.
   - Mantener `src/lib/rut.ts` como re-export fino mientras existan importadores o tests que lo usen directamente.
   - Reemplazar el helper suelto `runDigits` en `admin-client/src/lib/reports.ts:251` por `searchDigits` del adaptador
     neutral.
   - Actualizar `EmployerProfile.tsx`, `CreateWorkerModal.tsx` y `WorkerEditModal.tsx` para usar `nationalId`.

## Fuera de alcance
- No cambiar nombres de campos del contrato HTTP v3 (`run`, `rut`, `worker_run`, `employer_rut`) ni el formato de
  hash `telemetry-mark-v1` (requiere coordinación con `telemetry-api`).
- No modificar ni debilitar tests existentes.

## Criterios de aceptación
- La lógica chilena de módulo 11 y formato `12.345.678-5` existe solo en `telemetry-crypto-core/src/jurisdiction/cl/rut.rs`
  y `admin-client/src/jurisdiction/cl/rut.ts`.
- Tests nuevos de unidad para la interfaz neutral `NationalId` / `NationalIdAdapter` y prueba de que `pin.rs` rechaza
  coincidencias con cualquier `NationalId` genérico.
- Red de seguridad en verde sin cambios a tests existentes: `cargo fmt --all --check`,
  `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`,
  `cd admin-client && npm run build && npm test`.

## Reporte
_(lo completa el implementador)_
