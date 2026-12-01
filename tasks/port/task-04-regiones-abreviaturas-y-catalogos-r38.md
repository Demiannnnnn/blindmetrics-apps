# TASK-PORT-04 — Unificar regiones, abreviaturas R38 y vocabulario laboral en `jurisdiction/cl`

**Estado:** ⬜ pendiente · **Prioridad:** P2 · **Depende de:** PORT-03 · **Esfuerzo:** S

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
_(lo completa el implementador)_
