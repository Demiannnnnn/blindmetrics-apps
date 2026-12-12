# TASK-PORT-07 — Modularizar `attendance/service.rs` y formularios extensos de `admin-client`

**Estado:** ✅ terminada · **Prioridad:** P3 · **Depende de:** PORT-04 · **Esfuerzo:** M

## Contexto
Auditoría: [`docs/md/portabilidad-auditoria.md`](../../docs/md/portabilidad-auditoria.md) §4. Tres módulos restantes
concentran responsabilidades separables que vuelven más costoso adaptar la interfaz o las reglas de asistencia a otra
jurisdicción:
- `worker-client/service/src/attendance/service.rs`: **1.462 líneas** (1.443 prod + 19 tests).
- `admin-client/src/components/EmployerProfile.tsx`: **1.078 líneas** (perfil legal, lugares de trabajo, alertas y
  registro de incidentes técnicos en un solo archivo).
- `admin-client/src/components/WorkerDetailModal.tsx`: **991 líneas** (ficha, jornada, consentimiento, asistencia y
  acceso al portal en un solo componente).

## Qué hacer
1. **Worker service (`worker-client/service/src/attendance/`):**
   - Extraer submódulos internos cohesivos desde `service.rs` (p. ej. `pin_ops.rs` para alta/cambio/reseteo de PIN,
     `marks_ops.rs` para marcación y drenado offline, `queries.rs` para historial/jornada/correcciones), conservando la
     estructura pública `AttendanceService` y todos los tests en `service_tests.rs` intactos.
2. **Admin UI (`admin-client/src/components/`):**
   - Extraer de `EmployerProfile.tsx` subcomponentes hermanos por pestaña/sección (`EmployerLegalForm.tsx`,
     `WorkplacesPanel.tsx`, `AttendanceSettingsPanel.tsx`, `TechnicalIncidentsPanel.tsx`) sin alterar props ni estilos.
   - Extraer de `WorkerDetailModal.tsx` sus pestañas principales (`WorkerOverviewTab.tsx`, `WorkerScheduleTab.tsx`,
     `WorkerConsentTab.tsx`, `WorkerAttendanceTab.tsx`) manteniendo la API del modal intacta.

## Fuera de alcance
- No cambiar estilos, copy, layout ni flujos funcionales (solo extracción estructural).
- No tocar `background/worker.rs` ni `ipc_server.rs` (núcleo de infraestructura sin acoplamiento por país).

## Criterios de aceptación
- `service.rs`, `EmployerProfile.tsx` y `WorkerDetailModal.tsx` quedan como coordinadores breves (< 450 líneas prod).
- Cero cambios de comportamiento ni regresiones en `service_tests.rs`, `admin-client` ni `worker-client`.
- Verificación completa en verde: `cargo fmt --all --check`, `cargo clippy --workspace --all-targets -- -D warnings`,
  `cargo test --workspace`, `cd admin-client && npm run build && npm test`,
  `cd worker-client && npm run build && npm test`.

## Reporte
Terminada el 2026-12-12 (rama `dev-agents/port-07`). Solo extracción estructural: mismo copy, estilos, llamadas al
puente y orden de las acciones.

**Tamaños resultantes (líneas totales):**
- `attendance/service.rs`: 1.464 → **376** (coordinador: tipos, `new`, configuración y helpers comunes). Submódulos
  hijos en `attendance/service/`: `pin_ops.rs` (212), `marks_ops.rs` (241), `queries.rs` (402), `reminder_ops.rs`
  (119) y `lifecycle.rs` (149). Cada uno es `impl AttendanceService` con `use super::*;`; los helpers privados que se
  movieron quedaron `pub(super)`. La API pública de `AttendanceService` no cambió y `service_tests.rs` no se tocó.
- `EmployerProfile.tsx`: 1.078 → **49** (guarda el estado `profile`, muestra el encabezado y las 4 tarjetas, y
  reexporta `CHILEAN_REGIONS` y `formatAddress`). Nuevos: `EmployerLegalForm.tsx` (339), `WorkplacesPanel.tsx` (429),
  `WorkplaceDeleteDialog.tsx` (39), `AttendanceSettingsPanel.tsx` (92) y `TechnicalIncidentsPanel.tsx` (226).
- `WorkerDetailModal.tsx`: 993 → **378** (mantiene todo el estado, los manejadores y la barra de pestañas; la API
  del modal es la misma). Nuevos: `WorkerOverview.tsx` (156), `WorkerAttendanceTab.tsx` (192),
  `WorkerScheduleTab.tsx` (196), `WorkerConsentTab.tsx` (175), `WorkerEvidenceTab.tsx` (98) y
  `workerDetailShared.ts` (9, con `btn` y `fmtDate`).

**Desviaciones respecto del texto de la tarea:**
- El encabezado de la ficha (datos legales, acciones de ciclo de vida y acceso al portal) se extrajo como
  `WorkerOverview.tsx` y no como `WorkerOverviewTab.tsx`, porque no es una pestaña: se muestra siempre sobre la barra.
  Se agregó `WorkerEvidenceTab.tsx`, ya que el modal tiene 4 pestañas (asistencia, jornada, telemetría y evidencia).
- `WorkplacesPanel` recibe `employerAddress` (la dirección del empleador que se está editando), porque un lugar
  nuevo se precarga desde esa dirección, igual que antes con `profile.address`. Por eso el estado `profile` vive en
  `EmployerProfile`.
- Cada tarjeta de `EmployerProfile` carga sus datos con su propio `useEffect` (con guardia `isMounted`) en vez de un
  solo efecto con las 4 cargas; son las mismas llamadas al montar.
- Los modales de lugares e incidentes se renderizan justo después de su tarjeta y no al final del contenedor raíz.
  Son superposiciones `fixed`, así que se ven igual.
- `WorkplaceDeleteDialog.tsx` se separó para que `WorkplacesPanel.tsx` también quede bajo 450 líneas.

**Verificación (local, Node 22):** `cargo fmt --all --check` ✅, `cargo clippy --workspace --all-targets -- -D
warnings` ✅, `cargo test --workspace` ✅ (admin-client-core 180, sin fallas), `admin-client`: `npx tsc --noEmit`,
`npm run build` y `npm test` ✅ (148), `worker-client`: `npm run build` y `npm test` ✅ (52).

**Texto propuesto para archivos protegidos (los actualiza el dueño o el orquestador):**
- `tasks/README.md`, fila PORT-07: cambiar `⬜` por `✅`.
- `docs/md/portabilidad-auditoria.md` §4, filas "Monolito `attendance/service.rs`" y "Componentes React extensos":
  agregar al final "Resuelto en PORT-07 (2026-12-12): `service.rs` quedó en 376 líneas con submódulos `pin_ops`,
  `marks_ops`, `queries`, `reminder_ops` y `lifecycle`; `EmployerProfile.tsx` en 49 líneas con 4 paneles hermanos y
  `WorkerDetailModal.tsx` en 378 líneas con el encabezado y 4 pestañas en componentes propios."
