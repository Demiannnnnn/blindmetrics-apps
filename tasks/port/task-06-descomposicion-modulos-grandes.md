# TASK-PORT-06 — Descomponer monolitos de `admin-client` (`workers.rs`, `tauri-bridge.ts`, `telemetryHealth.ts`)

**Estado:** ✅ terminada · **Prioridad:** P2 · **Depende de:** PORT-02, PORT-03 · **Esfuerzo:** M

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

### Resumen
Los tres monolitos quedaron divididos sin cambiar comportamiento, DTOs, contratos ni nombres de comandos. Ningún test
existente cambió sus aserciones; los 1.643 líneas de tests de `workers.rs` se movieron sin cambios a `workers/tests.rs`.

### Archivos
- `admin-client/src-tauri/src/commands/workers.rs` (3.293 líneas) → `commands/workers/`:
  `mod.rs` (353: comandos CRUD, estado, telemetría, consentimiento y re-exports), `types.rs` (400: DTOs y enums),
  `validation.rs` (431: validadores de campos, formularios y consultas), `schedule.rs` (198: jornada pactada y su
  comando), `enrollment.rs` (144: verificación del paquete v2 y regeneración del código), `portal.rs` (50: acceso al
  portal de ex-trabajadores), `health.rs` (118: salud de telemetría) y `tests.rs`. `mod.rs` re-exporta todo con
  `pub use`, así que `main.rs`, `reports.rs` y `live_api_tests.rs` no cambiaron. Los ítems privados que se usan entre
  submódulos pasaron a `pub(super)` (siguen fuera de la API pública del crate).
- `admin-client/src/api/tauri-bridge.ts` (1.569 líneas) → punto de entrada de 15 líneas que re-exporta
  `src/api/bridge/{common,auth,telemetry,workers,vault,legal,employer,attendance,reports}.ts` (el mayor, `workers.ts`,
  389 líneas). `demo.ts` (datos de demostración) e `internal.ts` (`requireTauri` y la sesión en memoria, antes
  `let currentSession`, ahora `session.current`) no se re-exportan. Ningún componente cambió sus imports.
- `admin-client/src/lib/telemetryHealth.ts` queda solo con funciones puras (sin `react` ni `lucide-react`); el
  componente pasó a `src/components/TelemetryHealthAlerts.ts`. Se llama `.ts` y no `.tsx` porque ya estaba escrito con
  `React.createElement` y `node --test` no carga `.tsx`. `Dashboard.tsx` y `test/telemetry-health.test.mjs` solo
  cambiaron la ruta del import.

### Verificación
| Comando | Resultado | Detalle |
|:--|:--:|:--|
| `cargo fmt --all --check` | ✅ | |
| `cargo clippy --workspace --all-targets -- -D warnings` | ✅ | local, con las bibliotecas de sistema del CI |
| `cargo test --workspace` | ✅ | admin-client-core 180 tests, igual que antes; resto del workspace en verde |
| `cd admin-client && npm run build && npm test` | ✅ | `tsc` + Vite; 148/148 tests |
| `VITE_DEMO_MODE` fuera del build de producción | ✅ | `dist/` no contiene los datos de demostración |

### Documentación (archivos protegidos, texto propuesto)
`docs/check-drift.sh` marca `docs/informes/informe-tecnico/`, `.ai-context/architecture.md` y
`docs/md/admin-app-spec.md`. Son de solo lectura para implementadores (§6); texto propuesto para el orquestador:
- `.ai-context/architecture.md`, fila "IPC bridge": "`admin-client/src/api/tauri-bridge.ts` (punto de entrada; el
  código vive en `src/api/bridge/*.ts` por dominio, PORT-06)".
- `docs/informes/informe-tecnico/informe-tecnico.tex`: "Desde PORT-06, los comandos de trabajadores viven en
  `commands/workers/` (tipos, validación, jornada, enrolamiento, portal y salud de telemetría) y el puente IPC en
  `src/api/bridge/`, re-exportado desde `tauri-bridge.ts`; el componente de alertas de salud de telemetría pasó a
  `src/components/TelemetryHealthAlerts.ts`."
- `docs/md/portabilidad-auditoria.md` §4 y §5: marcar PORT-06 como hecha.
