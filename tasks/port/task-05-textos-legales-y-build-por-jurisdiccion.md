# TASK-PORT-05 — Aislar textos legales y aviso `LEG-07` por jurisdicción + limpiar `build.rs`

**Estado:** ⬜ pendiente · **Prioridad:** P2 · **Depende de:** PORT-01 · **Esfuerzo:** S

## Contexto
Auditoría: [`docs/md/portabilidad-auditoria.md`](../../docs/md/portabilidad-auditoria.md) §2 y §4. Las rutas a los
documentos legales chilenos (`docs/md/legal/*.md`) están repartidas en 5 archivos (`commands/legal.rs`,
`worker-client/service/src/legal.rs`, ambos `build.rs` y `TermsView.tsx`), el aviso regulatorio `LEG-07` está
duplicado literalmente en dos componentes React (`TermsGate.tsx:127-129` y `LegalDocumentsPanel.tsx:47-49`), y
`worker-client/service/build_support/placeholders.rs` reimplementa manualmente `find_placeholders` de
`telemetry-crypto-core` (mientras `admin-client` ya lo usa como `build-dependency`).

## Qué hacer
1. **Unificar verificación `LEG-06` en `build.rs`:**
   - Agregar `telemetry-crypto-core = { path = "../../telemetry-crypto-core" }` a `[build-dependencies]` en
     `worker-client/service/Cargo.toml` (igual que `admin-client/src-tauri/Cargo.toml:39`).
   - Usar `telemetry_crypto_core::legal::find_placeholders` desde `worker-client/service/build.rs` y eliminar la copia
     duplicada `worker-client/service/build_support/placeholders.rs` (actualizando el test correspondiente en
     `worker-client/service/src/legal.rs` solo para probar la función real sin duplicación, justificando el cambio en
     el Reporte).
2. **Desacoplar `telemetry-crypto-core/src/legal.rs` de literales chilenos:**
   - Mantener `parse_version` y `find_placeholders` compatibles con los textos actuales (`**Versión:**`, `MIENTRAS`),
     parametrizando marcadores/encabezados vía `LegalTextConfig` (con preset `CL_LEGAL_CONFIG` en `jurisdiction/cl/`).
   - Centralizar el manifiesto de nombres de documentos por país (p. ej. `EMPLOYER_TERMS`, `WORKER_TERMS`,
     `PRIVACY_POLICY` y sus rutas en `docs/md/legal/`) en `jurisdiction/cl/legal.rs`, **sin modificar ni un byte de
     los archivos `.md` en `docs/md/legal/`** (los hashes SHA-256 de `LEG-04` deben permanecer idénticos).
3. **Unificar el aviso regulatorio `LEG-07` en `admin-client`:**
   - Extraer el aviso fijo de `marco-legal-cl.md` §7 a `admin-client/src/jurisdiction/cl/notices.ts` (y un componente
     pequeño `RegulatoryNoticeBanner.tsx` reutilizable).
   - Reemplazar los bloques duplicados en `admin-client/src/components/TermsGate.tsx` y
     `admin-client/src/components/LegalDocumentsPanel.tsx`.

## Fuera de alcance
- No editar el contenido de `docs/md/legal/*.md` (cambiaría su SHA-256 y exigiría versión nueva).
- No cambiar el comportamiento de bloqueo de builds `release` (`LEG-06`).

## Criterios de aceptación
- `worker-client/service/build_support/placeholders.rs` eliminado; ambos `build.rs` usan `telemetry-crypto-core`.
- El aviso `LEG-07` existe en un único lugar de `admin-client/src/`.
- Hashes y versiones de los tres documentos en `docs/md/legal/` sin cambios (`cargo test -p telemetry-crypto-core`).
- Verificación completa en verde (`cargo fmt`, `cargo clippy`, `cargo test`, builds y tests de `admin-client` y
  `worker-client`).

## Reporte
_(lo completa el implementador)_
