# TASK-PORT-03 — Centralizar parámetros legales chilenos, zona horaria y locale

**Estado:** ✅ terminada · **Prioridad:** P1 · **Depende de:** PORT-01 · **Esfuerzo:** S

## Contexto
Auditoría: [`docs/md/portabilidad-auditoria.md`](../../docs/md/portabilidad-auditoria.md) §2–§3. Hoy `America/Santiago`
aparece en 16 archivos de producción, `es-CL` en 6, y los topes y plazos legales chilenos (44/42/40 h con vigencia,
10 h diarias, 12 h desconexión, 30 min alertas, 48 h correcciones, 90 días portal, 60/24 meses reportes, 300 chars nota)
están duplicados entre Rust y TypeScript (`PORT-03`). Además, `formatR38Date` está copiado textualmente en
`admin-client/src/lib/attendance.ts` y `admin-client/src/lib/telemetryHealth.ts`.

## Qué hacer
1. **Rust (`telemetry-crypto-core/src/jurisdiction/cl/rules.rs` + tipo neutral `LabourRules`):**
   - Definir una estructura `LabourRules` con la instancia `CL_RULES`:
     - `default_timezone: "America/Santiago"`, `default_locale: "es-CL"`.
     - Tabla con vigencia de máximo semanal (`WeeklyMaxEntry { from: Option<&str>, max_hours: u8 }`: 44 h hasta
       `2026-04-25`, 42 h desde `2026-04-26`, 40 h desde `2028-04-26`), `daily_max_hours: 10`,
       `min_disconnection_hours: 12`.
     - `missing_mark_grace_min: 30`, `disconnection_notice_min: 30`, `correction_opposition_hours: 48`,
       `history_retention_years: 5`, `report_max_months: 60`, `special_days_report_max_months: 24`,
       `ex_worker_portal_days: 90`, `absence_note_max_chars: 300`.
   - Consumir `CL_RULES` desde:
     - `admin-client/src-tauri/src/commands/workers.rs` (`12 * 60`, timezone por defecto),
     - `admin-client/src-tauri/src/commands/attendance.rs` (`America/Santiago`, `ABSENCE_NOTE_MAX_CHARS`),
     - `admin-client/src-tauri/src/commands/reports.rs` (`MAX_RANGE_MONTHS`, `MAX_RANGE_MONTHS_SUNDAYS`),
     - `worker-client/service/src/attendance/reminders.rs` (`30 min`),
     - `worker-client/service/src/attendance/service.rs` (`HISTORY_YEARS = 5`),
     - `worker-client/service/src/attendance/mod.rs` (mensaje de plazo de correcciones).
2. **TypeScript (`admin-client/src/jurisdiction/cl/rules.ts` y `worker-client/src/jurisdiction/cl/rules.ts`):**
   - Concentrar `DEFAULT_TIMEZONE`, `DEFAULT_LOCALE`, tabla con vigencia de `WEEKLY_MAX_HOURS_SCHEDULE`, topes diarios/desconexión
     y plazos legales en el módulo de jurisdicción de cada app.
   - Reemplazar las menciones sueltas de `'America/Santiago'` y `'es-CL'` en los componentes y helpers por estas constantes.
   - Eliminar la copia duplicada de `formatR38Date` en `admin-client/src/lib/telemetryHealth.ts:15` reutilizando el
     formateador único de fecha/hora.
   - Construir los mensajes de plazo (`48 horas`, `30 minutos`, `10 horas`, `12 horas`, `90 días`, `5 años`/`24 meses`)
     a partir de las constantes de `LabourRules`.

## Fuera de alcance
- No cambiar lógica de negocio ni fechas de vigencia actuales (Ley 21.561, R38).
- No crear un paquete npm compartido extra todavía.

## Criterios de aceptación
- Cero literales `'America/Santiago'` o `'es-CL'` fuera de `jurisdiction/cl/` en código de producción (salvo tests).
- Cero duplicación de `formatR38Date` en `admin-client/src/lib/`.
- Tests unitarios en Rust y Node verificando la tabla con vigencia (`2026-04-25` → 44, `2026-04-26` → 42,
  `2028-04-26` → 40) y la consistencia de todos los plazos.
- Verificación completa en verde (`cargo fmt`, `cargo clippy`, `cargo test`, `admin-client` y `worker-client` build + test).

## Reporte
- **Resumen:** Los parámetros legales chilenos quedan en un solo lugar por lenguaje: `telemetry-crypto-core/src/jurisdiction/cl/rules.rs` (`CL_RULES`, detrás del tipo neutral `jurisdiction::LabourRules` / `active_labour_rules()`) y `src/jurisdiction/cl/rules.ts` en admin-client y worker-client (detrás de `src/jurisdiction/labourRules.ts`: `LABOUR_RULES`, `DEFAULT_TIMEZONE`, `DEFAULT_LOCALE`, `WEEKLY_MAX_HOURS_SCHEDULE`, `weeklyMaxHoursOn`). Se reemplazaron todos los literales `America/Santiago`/`es-CL` de producción fuera de `jurisdiction/cl/`, los mensajes de plazo se construyen desde las constantes y se eliminó la copia de `formatR38Date` en `telemetryHealth.ts`. Sin cambios de valores, textos visibles ni comportamiento.
- **Archivos:**
  - `telemetry-crypto-core/src/jurisdiction/{labour_rules.rs,mod.rs,cl/mod.rs,cl/rules.rs}`, `telemetry-crypto-core/src/lib.rs`
  - `admin-client/src-tauri/src/commands/{workers.rs,attendance.rs,reports.rs}`
  - `worker-client/service/src/attendance/{reminders.rs,service.rs,mod.rs}`
  - `admin-client/src/jurisdiction/{labourRules.ts,cl/rules.ts}`, `admin-client/src/lib/{attendance.ts,telemetryHealth.ts,schedule.ts,reports.ts,portalAccess.ts}`, `admin-client/src/api/tauri-bridge.ts`, `admin-client/src/App.tsx` y 12 componentes; `admin-client/test/labour-rules.test.mjs`
  - `worker-client/src/jurisdiction/{labourRules.ts,cl/rules.ts}`, `worker-client/src/lib/attendance.ts`, `worker-client/src/views/MyDataView.tsx`, `worker-client/src/api/tauri-bridge.ts`, `worker-client/tsconfig.json`; `worker-client/test/labour-rules.test.mjs`
  - `docs/informes/informe-tecnico/informe-tecnico.tex`
- **Comandos** (CI "Quality Gates (Linux)" del PR #1, mismo set que §9):
  - `cargo fmt --all --check`: ✅
  - `cargo clippy --workspace --all-targets -- -D warnings`: ✅
  - `cargo test --workspace`: ✅ 443 passed, 0 failed (`admin-client-core` 180, `agent` 161 + 1, `agent-ipc` 17 + 8, `agent-ui-core` 15, `telemetry-crypto-core` 61, incluidos 3 tests nuevos de `jurisdiction::cl::rules`)
  - `cd admin-client && npm ci && npm run build && npm test`: ✅ 145/145 (7 nuevos)
  - `cd worker-client && npm ci && npm run build && npm test`: ✅ 52/52 (5 nuevos)
  - `docs/check-drift.sh origin/develop-AGENTS HEAD`: ✅ OK. `docs/build-docs.sh --check`: no ejecutado (sin tectonic/PlantUML en el entorno del agente); solo cambió texto del `.tex`, sin diagramas.
  - Localmente el agente corrió fmt/clippy/test de `telemetry-crypto-core` y ambas apps TS; los crates Tauri no compilan en su entorno sin librerías GTK/WebKit (no se instalaron, AGENTS.md §8), por eso la evidencia de esos crates es el CI.
- **Decisiones:**
  - Tipo neutral en `jurisdiction/labour_rules.rs` y instancia en `jurisdiction/cl/rules.rs`, consumida vía `Jurisdiction::labour_rules()` / `active_labour_rules()` (igual que `NationalId` en PORT-02). `CL_RULES` es `const`, así que constantes existentes (`ABSENCE_NOTE_MAX_CHARS`, `MAX_RANGE_MONTHS`, `MISSING_MARK_GRACE_MIN`, `HISTORY_YEARS`…) se mantienen como alias y su API pública no cambia.
  - Las consistencias (60 meses = 5 años, 24 ≤ 60, desconexión + jornada ≤ 24 h, tabla semanal ordenada, no creciente y mayor que el tope diario) se verifican en tiempo de compilación en Rust y en tests en TS.
  - La zona horaria de respaldo en `commands/attendance.rs` ahora sale de `worker_timezone()` (entrada válida → esa; si no, la de la jurisdicción); mismo resultado que el `chrono_tz::America::Santiago` anterior.
  - Las etiquetas de zonas horarias chilenas de `formatTimezoneLabel` pasan a `cl/rules.ts` (`timezoneLabels`), campo solo en TS porque Rust no las usa.
  - `worker-client/tsconfig.json` recibe `allowImportingTsExtensions` (como admin-client en PORT-02) para que `lib/attendance.ts` importe las reglas bajo `node --test`; no relaja ninguna regla de tipos.
  - Un test del worker compara su `CL_RULES` con el del admin para evitar que las dos copias TS diverjan (no se creó paquete npm compartido, fuera de alcance).
  - Rama `dev-agents/port-03`: `dev/port-03` no se puede crear en el remoto porque existe la rama `dev`.
- **Pendientes / bloqueos:** Ninguno en código. Los textos de `docs/md/portabilidad-auditoria.md` §3 siguen describiendo el estado previo (documento de auditoría, no se tocó).
- **Desviaciones del contrato:** Ninguna.
