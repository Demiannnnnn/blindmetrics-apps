# TASK-PORT-07 — Modularizar `attendance/service.rs` y formularios extensos de `admin-client`

**Estado:** ⬜ pendiente · **Prioridad:** P3 · **Depende de:** PORT-04 · **Esfuerzo:** M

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
_(lo completa el implementador)_
