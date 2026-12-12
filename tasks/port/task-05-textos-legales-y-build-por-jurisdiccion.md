# TASK-PORT-05 — Aislar textos legales y aviso `LEG-07` por jurisdicción + limpiar `build.rs`

**Estado:** ✅ terminada · **Prioridad:** P2 · **Depende de:** PORT-01 · **Esfuerzo:** S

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
Terminada el 2026-12-12 (rama `dev-agents/port-05`). Ningún archivo de `docs/md/legal/` cambió.

**1. Verificación LEG-06 unificada.** `worker-client/service/Cargo.toml` agrega
`telemetry-crypto-core = { path = "../../telemetry-crypto-core" }` en `[build-dependencies]`, igual que
`admin-client`. Su `build.rs` usa `telemetry_crypto_core::legal::find_placeholders` y se eliminó
`build_support/placeholders.rs`. El test de `worker-client/service/src/legal.rs` que comparaba la copia con la
función real ya no tiene sentido (no hay copia); lo reemplacé por uno que prueba la función real sobre el texto
embebido y que los archivos que revisa `build.rs` son los mismos que embebe el binario. Comprobé que un build
`release` del worker sigue bloqueado por LEG-06 (`cargo check --release -p agent` falla con los placeholders de
`terminos-trabajador.md`).

**2. `legal.rs` sin literales chilenos.** `telemetry-crypto-core/src/legal.rs` define `LegalTextConfig`
(marcador de versión, separador de notas y prefijos de placeholder) y las funciones `parse_version_with` y
`find_placeholders_with`. `parse_version` y `find_placeholders` conservan su firma y usan el preset
`CL_LEGAL_CONFIG` de `jurisdiction/cl/legal.rs`, que también tiene el manifiesto `EMPLOYER_TERMS`, `WORKER_TERMS`,
`PRIVACY_POLICY` (identificador de la API y archivo) y `LEGAL_TEXTS_DIR`. Ambos `build.rs`, el
`document` de `commands/legal.rs` y `WORKER_TERMS_DOCUMENT` leen el manifiesto. Los `include_str!` siguen con la
ruta literal porque la macro no acepta constantes; un test en cada app verifica que el texto embebido es el
archivo del manifiesto. Un test nuevo fija el SHA-256 y la versión de los tres documentos.

**3. Aviso LEG-07 en un solo lugar.** El texto está en `admin-client/src/jurisdiction/cl/notices.ts` y lo muestra
`RegulatoryNoticeBanner.tsx` en `TermsGate.tsx` y `LegalDocumentsPanel.tsx`. La prop `compact` conserva el espaciado
más estrecho que tenía el panel. Mismo texto y mismas clases; el panel usaba `<span>` y ahora es `<div>`, sin
diferencia visible porque es hijo de un contenedor flex. `test/regulatory-notice.test.mjs` verifica el texto y que
solo `notices.ts` lo contiene.

**Fuera de alcance, sin cambios:** `worker-client/src/views/TermsView.tsx` mantiene su mapa de nombres de archivo,
porque la tarea no pide moverlo y el manifiesto es de Rust. El aviso conserva la marca "Telemetry": renombrar las
apps de escritorio es una decisión pendiente del dueño.

**Verificación (local, Node 22):** `cargo fmt --all --check` ✅, `cargo clippy --workspace --all-targets -- -D
warnings` ✅, `cargo test --workspace` ✅ (núcleo 75, admin-client-core 181, agent 161), `admin-client`: `npx tsc
--noEmit`, `npm run build` y `npm test` ✅ (151), `worker-client`: `npm run build` y `npm test` ✅ (52).

**Texto propuesto para archivos protegidos (los actualiza el dueño o el orquestador):**
- `tasks/README.md`, fila PORT-05: cambiar `⬜` por `✅`.
- `docs/md/portabilidad-auditoria.md` §2 (fila "Textos legales embebidos") y §4 (fila "Duplicación en `build.rs` y
  `placeholders.rs`"): agregar al final "Resuelto en PORT-05 (2026-12-12): ambos `build.rs` usan
  `telemetry_crypto_core::legal::find_placeholders` y el manifiesto `jurisdiction/cl/legal.rs`;
  `build_support/placeholders.rs` eliminado; el aviso LEG-07 vive en `admin-client/src/jurisdiction/cl/notices.ts`."
