# TASK-HDOC-03: Informe legal e informe de seguridad

| Atributo | Detalle |
|:--|:--|
| **ID** | `HDOC-03` |
| **Estado** | ✅ terminada |
| **Depende de** | HDOC-01 |
| **Rama** | `dev/hdoc-03` |
| **Prioridad** | P1 |

## 1. Contexto

Decisión del dueño (2026-11-22): `docs/` es documentación **para humanos** (técnica, legal, operativa), en
formatos PNG/SVG (diagramas) y LaTeX con su PDF y DOCX ya compilados. Sigue al pie de la letra
`.ai-context/docs-standard.md` (estándar común del ecosistema). El kit común (clase LaTeX, estilo PlantUML,
plantilla DOCX, `build-docs.sh`) está en `/Users/demian/Documents/Github/_sii/docs-kit/kit/`.
Herramientas: `plantuml` en `/Users/demian/Documents/Github/_sii/orch/bin/plantuml`, `tectonic`, `pandoc`, `dot`.

Repositorio: `blindmetrics-apps` (tipo: apps; API HTTP: no; interfaz de usuario: sí).

## 2. Requerimientos

- **RF-01:** `docs/informes/informe-legal/informe-legal.tex` (+ PDF + DOCX): marco normativo chileno aplicable al
  dominio de este repositorio, ley por ley (artículos, obligación, cómo la cumple el software con referencia a
  módulo/archivo, evidencia, brechas y riesgos) y matriz de cumplimiento, según §3 del estándar. Incluye
  protección de datos (Ley 19.628 y Ley 21.719 con su vigencia), ciberseguridad (Ley 21.663) y las normas
  específicas del dominio. Usa `.ai-context/constraints.md`, `docs/md/` (incl. textos legales existentes) y
  la carpeta `legal/` si existe. Aviso visible: no constituye asesoría legal; requiere validación de abogado.
- **RF-02:** `docs/informes/informe-seguridad/informe-seguridad.tex` (+ PDF + DOCX): STRIDE, activos,
  superficies, controles implementados con referencia a IDs `SEC-*`/equivalentes y al código, cifrado,
  secretos, auditoría, respuesta a incidentes, brechas.

## 3. Reglas

- **Nada inventado:** versiones, rutas, tablas, endpoints, variables y cantidades de tests se obtienen leyendo el
  repositorio (Cargo.toml/package.json, migraciones, código, CI, `.env.example`, `tasks/`). Lo no implementado se
  declara "planificado (TASK-XXX)". Cifras legales (tasas, topes, plazos) con fuente y fecha.
- No cambies código de producto (salvo lo que pida explícitamente esta tarea). No borres contenido: mover sí.
- Corre `docs/build-docs.sh` y `docs/build-docs.sh --check`; los diagramas PNG/SVG generados se commitean. Los PDF/DOCX no se versionan (se generan localmente para revisar y los publica CI en la release `docs-latest`).
- Revisa visualmente al menos la primera y una página interior de cada PDF (convierte a PNG si necesitas mirar)
  para detectar texto desbordado, figuras ilegibles o caracteres rotos; corrige antes de commitear.

## 4. Criterios de aceptación

- [ ] Ambos informes compilados; cada afirmación de cumplimiento apunta a código, test o documento.
- [ ] Brechas declaradas honestamente.
- [ ] `docs/build-docs.sh --check` pasa; verificación de AGENTS.md sin regresiones.
- [ ] Reporte con la salida real de los comandos y la lista de archivos generados (con número de páginas de cada PDF).

## Reporte

**Qué se hizo.** Se escribieron el informe legal y el informe de seguridad (LaTeX, con su PDF y DOCX generados localmente y sin versionar) y un diagrama nuevo de límites de confianza (`limites-confianza.puml`, con su SVG y PNG versionados). La rama `wip/hdoc-03-old` contenía solo trabajo de HDOC-01, así que no hubo nada que reutilizar de ella. No se tocó código de producto ni los textos de `docs/md/legal/` (cambiar una coma cambia su hash).

**Archivos creados o modificados.**

| Archivo | Páginas del PDF |
|:--|:--:|
| `docs/informes/informe-legal/informe-legal.tex` (+ `.pdf` y `.docx` no versionados) | 28 |
| `docs/informes/informe-seguridad/informe-seguridad.tex` (+ `.pdf` y `.docx` no versionados) | 28 |
| `docs/diagramas/fuentes/limites-confianza.puml`, `docs/diagramas/svg/limites-confianza.svg`, `docs/diagramas/png/limites-confianza.png` | figura |
| `docs/.build-hashes` (hashes del diagrama nuevo) | -- |
| `tasks/hdoc/task-03-legal-seguridad.md` (Estado y Reporte) | -- |

**Verificación (2026-12-01, rama `dev/hdoc-03`).**

| Comando | Resultado |
|:--|:--|
| `cargo fmt --all --check` | exit 0, sin diferencias |
| `cargo clippy --workspace --all-targets -- -D warnings` | exit 0, sin advertencias (aviso de Cargo: el crate transitivo `block` 0.1.6 tiene código que una versión futura de Rust rechazará) |
| `cargo test --workspace` | exit 0, 434 pruebas aprobadas: crypto-core 52, agent 161 + 1 (`cli`), agent-ipc 17 + 8, agent-ui-core 15, admin-client-core 180 |
| `cargo clippy --workspace -- -D clippy::unwrap_used -D clippy::expect_used` (extra, sin pruebas) | exit 0 |
| `cd admin-client && npm test` / `npm run build` | 134 aprobadas, 0 fallas / build correcto |
| `cd worker-client && npm test` / `npm run build` | 47 aprobadas, 0 fallas / build correcto |
| `docs/build-docs.sh` y `docs/build-docs.sh --check` | OK: toda la documentación se regenera sin errores y está al día |
| `docs/check-drift.sh develop-AGENTS HEAD` | OK: documentación al día |

Revisión visual: se convirtieron a PNG la portada y varias páginas interiores de ambos PDF (matriz R38, inventario de activos, tabla STRIDE) y el diagrama nuevo. Se corrigió un desborde inicial de las tablas largas (columnas más estrechas, texto alineado a la izquierda y puntos de corte en rutas y hashes). Se comprobó que el DOCX no contiene restos de las macros usadas.

**Decisiones.**
- La R38 se leyó completa desde el Diario Oficial (CVE 2489163) y la numeración de artículos es la del texto oficial.
- Se usó la numeración de reglas de `.ai-context/constraints.md`, que difiere de la del README y del informe técnico.
- Las obligaciones que recaen en `telemetry-api` y `telemetry-web` se marcan **Servidor**: sus repositorios no se pueden leer desde este worktree y no se dieron por verificadas.
- Las cifras de la Ley 21.719/21.855 y de la Ley 21.663 salen de fuentes secundarias (BCN, estudios jurídicos) y llevan fecha de consulta y la marca *verificar*.

**Hallazgos principales (detalle en los informes).**
- Ley 21.719: la Ley 21.855 (publicada el 2026-11-23) postergó su vigencia al **2027-10-15**. `docs/md/legal/marco-legal-cl.md` §4 todavía dice 2026-12-01.
- SEC-09 no está completa: el administrador no compara el `worker_id` ni la categoría del interior del sobre con los del registro (`admin-client/src-tauri/src/commands/telemetry.rs`).
- Sin análisis de dependencias en CI (ni `cargo audit`/`deny` ni Dependabot) y sin procedimiento de respuesta a incidentes.
- Otras brechas de seguridad: permisos de `offline.db` y `config.json` no explícitos, contador de PIN solo en memoria, auto-bloqueo en la interfaz web con 5 a 30 min frente a la regla de 1 a 60, tubería de Windows sin ACL propia, acciones de CI fijadas por etiqueta, sobres sin autenticación del remitente.
- El producto no tiene autorización ni certificación de la DT; los tres textos legales siguen como borrador con 23 marcadores pendientes en total.
- Riesgo de interpretación: exigir la aceptación de términos antes de la primera marca podría leerse como bloqueo (R38 arts. 38 y 58 k).

**Pendientes y discrepancias fuera del alcance (no corregidas).**
- `README.md` dice PIN de 4 dígitos (el código exige 6 a 8), un hash que incluye el PIN (no lo incluye), seis reportes desde la consola (hay cinco endpoints), `unsafe` prohibido (hay 4 bloques de FFI) y *firma criptográfica* y *no repudio* (solo hay hash encadenado). `.env.example` define `ADMIN_AUTO_LOCK_MINUTES`, que ningún código lee. Se recomienda una tarea DOCSYNC; la lista está en la tabla de discrepancias del informe legal.
- Las pruebas contra un servidor real (`--features live-api`) son opcionales y no se ejecutaron.
- Las afirmaciones legales no han sido revisadas por un abogado.

**Desviaciones del contrato.** Ninguna. No se agregaron dependencias.

> **Trabajo previo (2026-11-23, interrumpido por cuota):** rama `wip/hdoc-03-old` (`git log -p develop-AGENTS..wip/hdoc-03-old`). Reutiliza lo que siga siendo correcto respecto del código actual; no lo copies a ciegas.
