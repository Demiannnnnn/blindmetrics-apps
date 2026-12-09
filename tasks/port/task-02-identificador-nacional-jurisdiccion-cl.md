# TASK-PORT-02 — Aislar RUT/RUN en `jurisdiction/cl` detrás de `NationalId`

**Estado:** ✅ terminada · **Prioridad:** P1 · **Depende de:** PORT-01 · **Esfuerzo:** M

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
- **Resumen:** Se aisló la validación módulo 11 y el formateo canónico del RUT/RUN chileno exclusivamente en `telemetry-crypto-core/src/jurisdiction/cl/rut.rs` (Rust) y `admin-client/src/jurisdiction/cl/rut.ts` (TypeScript), exponiendo las interfaces neutrales `Jurisdiction`/`NationalId`/`JurisdictionId` y `NationalIdAdapter`/`nationalId` (`PORT-01`, `PORT-02`). Se desacoplaron `pin.rs` (agregando `validate_pin_with_id` genérico y manteniendo `validate_pin`), `attendance.rs` (conservando el orden de campos JSON v1 y el vector compartido byte a byte), `commands/employer.rs`, `commands/workers.rs`, `lib/reports.ts` (eliminando `runDigits`) y los formularios React (`EmployerProfile.tsx`, `CreateWorkerModal.tsx`, `WorkerEditModal.tsx`), manteniendo los re-exports de compatibilidad en `telemetry-crypto-core/src/lib.rs` y `admin-client/src/lib/rut.ts`.
- **Archivos:**
  - `telemetry-crypto-core/src/jurisdiction/mod.rs`, `telemetry-crypto-core/src/jurisdiction/cl/mod.rs`, `telemetry-crypto-core/src/jurisdiction/cl/rut.rs` (movido desde `src/rut.rs`), `telemetry-crypto-core/src/lib.rs`, `telemetry-crypto-core/src/pin.rs`, `telemetry-crypto-core/src/attendance.rs`
  - `admin-client/src-tauri/src/commands/employer.rs`, `admin-client/src-tauri/src/commands/workers.rs`
  - `admin-client/src/jurisdiction/nationalId.ts`, `admin-client/src/jurisdiction/cl/rut.ts`, `admin-client/src/lib/rut.ts`, `admin-client/src/lib/reports.ts`, `admin-client/src/components/EmployerProfile.tsx`, `admin-client/src/components/CreateWorkerModal.tsx`, `admin-client/src/components/WorkerEditModal.tsx`, `admin-client/tsconfig.json`, `admin-client/test/national-id.test.mjs`
- **Comandos:**
  - `cargo fmt --all --check`: ✅ OK
  - `cargo clippy --workspace --all-targets -- -D warnings`: ✅ OK (0 warnings)
  - `cargo clippy --workspace -- -D clippy::unwrap_used -D clippy::expect_used`: ✅ OK (0 warnings)
  - `cargo test --workspace`: ✅ 440 passed, 0 failed (`admin-client-core` 180, `agent` 161 + 1 CLI, `agent-ipc` 17 + 8 integración, `agent-ui-core` 15, `telemetry-crypto-core` 58; incluidos 6 tests nuevos de `jurisdiction`, `pin` genérico y `attendance`)
  - `cd admin-client && npm ci && npm run build && npm test`: ✅ build (`tsc && vite build`) OK y 138/138 tests Node en verde (incluidos 4 tests nuevos en `test/national-id.test.mjs` y todos los tests existentes sin modificar)
- **Decisiones:**
  - Se definió `NationalId` como trait objet-safe en Rust junto al enum concreto `JurisdictionId` y `Jurisdiction { Cl }` para permitir tanto despacho por jurisdicción activa como pruebas genéricas directas en `validate_pin_with_id<N: NationalId + ?Sized>` sin acoplar `pin.rs` a Chile. Se preservó el fallback de extracción de dígitos previos al guion en `validate_pin` para conservar la compatibilidad con entradas parciales o sin dígito verificador válido.
  - Se habilitó `"allowImportingTsExtensions": true` en `admin-client/tsconfig.json` (con `noEmit: true` y `moduleResolution: "bundler"`, sin relajar ninguna regla de tipado ni strictness) porque los módulos puros en `src/lib/` y `src/jurisdiction/` ahora importan entre sí y `npm test` ejecuta `node --test test/*.test.mjs` directamente con Node ESM nativo, que exige la extensión `.ts` en importaciones relativas.
  - No se modificaron archivos protegidos (`docs/`, `.ai-context/`, `tasks/README.md`) porque `PORT-02` es una refactorización interna que no altera comportamiento, contrato HTTP, modelo de datos ni despliegue.
- **Pendientes / bloqueos:** Ninguno.
- **Desviaciones del contrato:** Ninguna (`CanonicalMark` JSON v1, `tests/vectors/attendance-mark-v1.json` y campos wire `run`/`rut`/`worker_run`/`employer_rut` sin cambios).

### Correcciones del orquestador tras la revisión (Claude, 2026-12-09, sin cuota de agy)
- [major] `consentCategories.ts` tenía una copia completa del módulo 11 (`isValidRut`): se eliminó y
  `validateWorkerIdentity` usa `nationalId.validate` (módulo 11 queda solo en `jurisdiction/cl/rut.{rs,ts}`).
- [minor] `EmployerProfile.tsx` usaba el placeholder literal `76.123.456-7`: ahora `nationalId.placeholder`; las
  etiquetas de empleador y trabajador usan `nationalId.label`.
- Verificación: `npx tsc --noEmit` OK; `npm test` (admin-client) 138/138.
