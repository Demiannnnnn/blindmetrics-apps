# TASK-PORT-03 — Centralizar parámetros legales chilenos, zona horaria y locale

**Estado:** ⬜ pendiente · **Prioridad:** P1 · **Depende de:** PORT-01 · **Esfuerzo:** S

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
_(lo completa el implementador)_
