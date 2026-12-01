# TASK-PORT-06 — Descomponer monolitos de `admin-client` (`workers.rs`, `tauri-bridge.ts`, `telemetryHealth.ts`)

**Estado:** ⬜ pendiente · **Prioridad:** P2 · **Depende de:** PORT-02, PORT-03 · **Esfuerzo:** M

## Contexto
Auditoría: [`docs/md/portabilidad-auditoria.md`](../../docs/md/portabilidad-auditoria.md) §4. Los archivos más
grandes del lado administrador acumulan múltiples subdominios y dificultan el mantenimiento y las futuras
adaptaciones por país:
- `admin-client/src-tauri/src/commands/workers.rs`: **3.284 líneas** (1.640 prod + 1.644 tests).
- `admin-client/src/api/tauri-bridge.ts`: **1.568 líneas** (11 dominios + mocks `VITE_DEMO_MODE`).
- `admin-client/src/lib/telemetryHealth.ts`: **387 líneas** que mezclan helpers puros con componentes JSX (`React` +
  `lucide-react`) dentro de `src/lib/`.

## Qué hacer
1. **Dividir `admin-client/src-tauri/src/commands/workers.rs` en módulo directorio `commands/workers/`:**
   - `mod.rs` (re-exports públicos intactos y funciones CRUD de trabajadores),
   - `types.rs` (DTOs y enums de trabajadores/jornada/consentimiento),
   - `validation.rs` (validadores de formularios y campos),
   - `schedule.rs` (validación y actualización de jornada pactada),
   - `enrollment.rs` (verificación criptográfica del paquete v2 y regeneración de código),
   - `portal.rs` (acceso al portal de ex-trabajadores) y `health.rs` (salud de telemetría).
   - Mantener intactos los nombres de todos los `#[tauri::command]` y los 100 % de los tests existentes.
2. **Dividir `admin-client/src/api/tauri-bridge.ts` internamente en `src/api/bridge/`:**
   - Separar por dominio (`auth.ts`, `workers.ts`, `attendance.ts`, `reports.ts`, `vault.ts`, `employer.ts`, `legal.ts`,
     `telemetry.ts`, `demo.ts`) y re-exportar todo desde `admin-client/src/api/tauri-bridge.ts` para conservar el punto
     de entrada único (`conventions.md`).
   - Verificar que `VITE_DEMO_MODE` siga eliminándose de builds de producción (PLAT-02).
3. **Limpiar `admin-client/src/lib/telemetryHealth.ts`:**
   - Dejar solo funciones puras en `src/lib/telemetryHealth.ts` (sin imports de `React` ni `lucide-react`) y mover las
     piezas JSX a un componente en `src/components/TelemetryHealthAlerts.tsx`.

## Fuera de alcance
- No cambiar comportamiento observable, DTOs, contratos HTTP ni lógica de negocio.
- No modificar aserciones de tests existentes.

## Criterios de aceptación
- Ningún archivo dentro de `commands/workers/` ni `src/api/bridge/` supera ~500 líneas de código de producción.
- `admin-client/src/lib/telemetryHealth.ts` no importa `react` ni `lucide-react`.
- Todos los imports existentes desde `../api/tauri-bridge` siguen funcionando sin cambios masivos.
- Red de seguridad completa en verde: `cargo fmt --all --check`, `cargo clippy --workspace --all-targets -- -D warnings`,
  `cargo test --workspace`, `cd admin-client && npm run build && npm test`.

## Reporte
_(lo completa el implementador)_
