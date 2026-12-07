# TASK-KIT-ADOPT-01 — RUT/RUN desde la librería común `raysac-kit` (crate y admin-client)

| Atributo | Detalle |
|:--|:--|
| **ID** | `KIT-ADOPT-01` |
| **Estado** | ⬜ pendiente |
| **Depende de** | raysac-kit `v0.1.0` / `npm-v0.1.0` (ADR-0010); **después de** `blindmetrics-api` KIT-ADOPT-01 |
| **Prioridad** | P2 |
| **Reemplaza** | `TV-01` para el RUT (los vectores se prueban una vez en el kit; aquí solo el adaptador) |

## Contexto

Tres copias del RUT en este repo: `telemetry-crypto-core/src/rut.rs` (Rust), `admin-client/src/lib/rut.ts` (espejo
TS) y un `isValidRut` suelto en `admin-client/src/components/consentCategories.ts`. Las tres exigen cuerpo
≥ 1.000.000 y usan la forma con puntos `12.345.678-5`, igual que `blindmetrics-api`.

La API **no migra** su forma guardada (las marcas de asistencia firmadas incluyen el RUT como texto; ver
`blindmetrics-api/tasks/eco/task-kit-adopt-01.md`). Las apps deben seguir produciendo **exactamente** la misma forma
con puntos (`format_dotted` del kit) para que lo que firman o envían no cambie.

## Qué hacer

1. **Rust** (`telemetry-crypto-core`): dependencia `raysac-kit` (tag `v0.1.0`, feature `rut`), `.cargo/config.toml`
   con `git-fetch-with-cli`; `rut.rs` queda como adaptador (mismo `RutError` y API) que delega en el kit; quitar
   `MIN_RUT_BODY`.
2. **TS** (`admin-client`, npm): `"@raysac/kit": "git+https://github.com/Demiannnnnn/raysac-kit.git#npm-v0.1.0"`;
   `lib/rut.ts` delega en `@raysac/kit/rut` conservando sus exports (`computeDv`, `cleanRut`, `formatRut`,
   `parseRut`, `validateRut`, `formatRutLive`); `consentCategories.ts` usa `lib/rut.ts` (sin copia propia).
3. **CI**: acción `.github/actions/raysac-kit-access` (copiar de `gestion-comercial`) antes de cada `cargo`/`npm ci`;
   builds de Tauri con el mismo secreto `RAYSAC_KIT_TOKEN`.
4. Tests existentes sin modificar, salvo los que afirmen el mínimo de 1.000.000 (justificados en el Reporte); test
   nuevo: `999.999-K` válido y formateado `999.999-K`; la salida con puntos de cuerpos ≥ 1.000.000 es idéntica a la
   anterior.
5. Docs según `docs/docs-map.tsv`.
