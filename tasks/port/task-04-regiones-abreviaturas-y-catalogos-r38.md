# TASK-PORT-04 — Unificar regiones, abreviaturas R38 y vocabulario laboral en `jurisdiction/cl`

**Estado:** ✅ terminada · **Prioridad:** P2 · **Depende de:** PORT-03 · **Esfuerzo:** S

## Contexto
Auditoría: [`docs/md/portabilidad-auditoria.md`](../../docs/md/portabilidad-auditoria.md) §2 y §4. Existen catálogos
chilenos duplicados (y en el caso de las regiones, divergentes) entre Rust y TypeScript:
- `OFFICIAL_REGIONS` en `admin-client/src-tauri/src/commands/employer.rs:14` (con prefijo `"Región de …"`) vs.
  `CHILEAN_REGIONS` en `admin-client/src/lib/employer.ts:3` (sin prefijo salvo RM).
- `R38_ABBREVIATIONS` (14 códigos art. 28 g + regla de contradicción `A.I.`/`A.J`) duplicadas en
  `admin-client/src-tauri/src/commands/attendance.rs:301,554` y `admin-client/src/lib/attendance.ts:534,569`.
- Menú de reportes R38 art. 27, etiquetas de `art22_exempt`, menciones a DT y vocabulario local (`colación`) repartidos.

## Qué hacer
1. **Regiones administrativas (`PORT-01`, `PORT-02`):**
   - Mover `OFFICIAL_REGIONS` y `validate_region` (incluyendo normalización de alias `"RM"`, sin prefijo) a
     `telemetry-crypto-core/src/jurisdiction/cl/regions.rs` detrás de una interfaz neutral `AdministrativeRegions`.
   - Consumir esa fuente única en `admin-client/src-tauri/src/commands/employer.rs`.
   - Mover `CHILEAN_REGIONS` y `formatAddress` a `admin-client/src/jurisdiction/cl/regions.ts` (re-exportando en
     `src/lib/employer.ts` para compatibilidad) y agregar un test que verifique consistencia entre la lista TS y la
     normalización en Rust.
2. **Abreviaturas oficiales y catálogos R38 (`PORT-01`, `PORT-03`):**
   - Mover `R38_ABBREVIATIONS` y su validación de contradicción (`A.I.` vs. `A.J`) a
     `telemetry-crypto-core/src/jurisdiction/cl/r38.rs` bajo un tipo neutral `AbsenceCodeCatalog`.
   - En `admin-client/src/jurisdiction/cl/r38.ts`, concentrar `R38_ABBREVIATIONS`, el menú de 6 reportes art. 27 y
     las etiquetas de `JourneyType`, re-exportando desde `src/lib/attendance.ts` y `src/lib/reports.ts` para no romper
     importadores ni tests.
3. **Diccionario de terminología laboral local:**
   - Centralizar en `src/jurisdiction/cl/labels.ts` (admin y worker) las etiquetas dependientes de la ley chilena:
     nombre local de pausa (`colación`), explicación de exención de jornada (`art. 22 inc. 2° del Código del Trabajo`),
     y nombre de la autoridad laboral (`Dirección del Trabajo` / `Res. Ex. N°38`), consumiéndolo en las vistas y helpers.

## Fuera de alcance
- No renombrar campos del contrato HTTP (`commune`, `region`, `art22_exempt`).
- No alterar textos legales de `docs/md/legal/*.md`.

## Criterios de aceptación
- Una sola fuente Rust para regiones y abreviaturas en `telemetry-crypto-core/src/jurisdiction/cl/`.
- `admin-client/src-tauri/src/commands/employer.rs` y `attendance.rs` ya no definen listas locales de regiones ni
  abreviaturas.
- Tests unitarios para `AdministrativeRegions` y `AbsenceCodeCatalog`, más todos los tests existentes en verde
  (`employer.test.mjs`, `absences-effective-time.test.mjs`, `reports.test.mjs`, `cargo test --workspace`).

## Reporte
- **Resumen:** Regiones y abreviaturas oficiales quedan con una sola fuente en Rust: `telemetry-crypto-core/src/jurisdiction/cl/{regions.rs,r38.rs}` (`CL_REGIONS`, `CL_ABSENCE_CODES`), detrás de los tipos neutrales `jurisdiction::AdministrativeRegions` y `jurisdiction::AbsenceCodeCatalog` (`Jurisdiction::regions()` / `absence_codes()`, `active_regions()` / `active_absence_codes()`). `employer.rs` y `attendance.rs` ya no definen listas locales (se eliminaron `OFFICIAL_REGIONS` y `R38_ABBREVIATIONS`). En TS, `admin-client/src/jurisdiction/cl/{regions.ts,r38.ts,labels.ts}` y `worker-client/src/jurisdiction/cl/labels.ts` concentran regiones, `formatAddress`, abreviaturas, menú de reportes art. 27, etiquetas de `JourneyType`, `colación`, exención art. 22 y autoridad laboral; `lib/employer.ts`, `lib/attendance.ts`, `lib/reports.ts` y `lib/schedule.ts` los reexportan. Sin cambios de valores, textos visibles ni campos HTTP.
- **Archivos:**
  - `telemetry-crypto-core/src/jurisdiction/{mod.rs,regions.rs,absence_codes.rs,cl/mod.rs,cl/regions.rs,cl/r38.rs}`
  - `admin-client/src-tauri/src/commands/{employer.rs,attendance.rs}`
  - `admin-client/src/jurisdiction/cl/{regions.ts,r38.ts,labels.ts}`, `admin-client/src/lib/{employer.ts,attendance.ts,reports.ts,schedule.ts}`, 7 componentes (`AbsenceModal`, `AttendanceDays`, `CreateWorkerModal`, `EmployeeCard`, `LegalReports`, `WorkerDetailModal`, `WorkerEditModal`); `admin-client/test/{employer.test.mjs,absences-effective-time.test.mjs}`
  - `worker-client/src/jurisdiction/cl/labels.ts`, `worker-client/src/lib/attendance.ts`, `worker-client/src/views/AttendanceView.tsx`
- **Comandos:**
  - `cargo fmt --all --check`: ✅ (local)
  - `cargo clippy -p telemetry-crypto-core --all-targets -- -D warnings`: ✅ (local)
  - `cargo test -p telemetry-crypto-core`: ✅ 72 + 10 + 17 passed (incluye 11 tests nuevos de `cl::regions`, `cl::r38` y `jurisdiction`)
  - `cargo clippy --workspace` / `cargo test --workspace`: los crates Tauri no compilan en el entorno del agente sin GTK/WebKit (no se instalaron, AGENTS.md §8); la evidencia es el CI "Quality Gates (Linux)" del PR.
  - `cd admin-client && npm ci && npm run build && npm test`: ✅ 148/148 (3 nuevos)
  - `cd worker-client && npm ci && npm run build && npm test`: ✅ 52/52
- **Decisiones:**
  - Los mensajes de error de `validate_region` y de la abreviatura se arman con `country_name`, `len()` y `source` del catálogo; el texto resultante es idéntico al anterior.
  - El formulario TS sigue ofreciendo nombres cortos (sin "Región de"/"Región del"); Rust los normaliza al nombre oficial. El test de paridad lee `CL_OFFICIAL_REGIONS` y `CL_R38_ABBREVIATIONS` del `.rs` y compara la lista oficial, los nombres cortos y la regla de contradicción `A.I.`/`A.J`.
  - `JOURNEY_TYPE_LABELS` se movió desde `lib/schedule.ts` a `cl/r38.ts` (art. 25.1 e) y se reexporta desde `schedule.ts` y `attendance.ts`.
  - Textos legales largos de `TermsGate`, `LegalDocumentsPanel`, `EmployerProfile`, `CorrectionModal` y `ScheduleEditor` que nombran a la DT quedaron como estaban: son párrafos legales completos, no etiquetas reutilizables.
  - Rama `dev-agents/port-04`: `dev/port-04` no se puede crear porque existe la rama `dev`.
- **Pendientes / bloqueos:** Ninguno en código. `docs/md/portabilidad-auditoria.md` sigue describiendo el estado previo (documento protegido, no se tocó).
- **Desviaciones del contrato:** Ninguna.
