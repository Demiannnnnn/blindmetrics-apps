# TASK-DOCOPS-01 — Docs como código: compilación en CI, mapa de deriva y auditoría de vigencia

**Estado:** ✅ terminada · **Depende de:** HDOC-01 · **Decisión del dueño:** 2026-11-27 · **Modelo:** documentación

## Por qué
El riesgo de tener mucha documentación es que el código avance y los informes queden atrás. Desde ahora los
docs se tratan como código: las fuentes (`.tex`, `.puml`, OpenAPI exportado del código) viven en el repo, un
workflow compila los PDF/DOCX en cada merge y los publica en la release `docs-latest` (los PDF/DOCX ya **no**
se versionan), y hay un mapa código→docs que detecta automáticamente cuándo un cambio dejó docs atrás.

## Kit común (copiar desde `/Users/demian/Documents/Github/_sii/docs-kit/kit/`, sin modificar)
- `build-docs.sh` → `docs/build-docs.sh` (nuevo: `--out DIR`; PDF/DOCX fuera de git)
- `check-drift.sh` → `docs/check-drift.sh`
- `workflows/docs.yml` → `.github/workflows/docs.yml`
- `../ESTANDAR-DOCS.md` → `.ai-context/docs-standard.md`

## Qué hacer
1. Copiar el kit. Agregar a `.gitignore` `docs/informes/**/*.pdf` y `docs/informes/**/*.docx`; si hay PDF/DOCX
   de informes versionados, `git rm --cached` (no borrar el archivo local). SVG/PNG de diagramas SÍ se versionan.
2. Crear `docs/docs-map.tsv` ajustado a la estructura REAL del repo: una línea por área de código
   (`<patrón>\t<docs separados por coma>`), cubriendo como mínimo rutas/handlers HTTP, modelo de datos y
   migraciones, reglas de negocio/cálculo, autenticación/seguridad, configuración (`.env.example`, config),
   despliegue (`fly.toml`, Dockerfile, CI), UI/páginas y librería pública. Los docs destino son prefijos de
   ruta: `docs/diagramas/fuentes/<x>.puml`, `docs/informes/<slug>/`, `docs/api/`, `README.md`,
   `.ai-context/<x>.md`. Incluir informes aún planificados (HDOC-02..04) con su ruta final.
3. **Auditoría de vigencia** (lo más importante): comparar README, `.puml`, `docs/md/`, `.ai-context/`
   (`api-contract`/`public-api`, `architecture`, `implementation-status`, `handoff`) contra el código actual.
   Corregir toda discrepancia (rutas, tipos, tablas, variables de entorno, versiones, cantidad de tests,
   estado de tareas). Registrar en el Reporte una tabla `documento | discrepancia | corrección`.
4. README raíz, sección **Documentación**: cada PDF/DOCX enlaza a
   `https://github.com/Demiannnnnn/<repo>/releases/download/docs-latest/<slug>.pdf` (y `.docx`); los
   diagramas siguen enlazando a `docs/diagramas/png|svg`. Explicar en una línea que los informes se compilan
   en CI y cómo generarlos localmente (`docs/build-docs.sh`).
5. OpenAPI (solo repos con API HTTP): si ya existe exportación desde el código, agregar un test que falle si
   `docs/api/openapi.json` versionado difiere del generado. Si aún no existe, agregar ese requisito
   (test de deriva) a `tasks/hdoc/task-05-swagger-openapi.md`.
6. `AGENTS.md`: agregar sección **Documentación viva y tests honestos** con: (a) toda tarea que cambie
   comportamiento, API, datos, configuración o despliegue actualiza en la misma rama los docs que indica
   `docs/docs-map.tsv` y corre `docs/build-docs.sh` + `docs/check-drift.sh develop-AGENTS HEAD`; (b) Swagger
   sale de anotaciones del código, nunca a mano; (c) los tests se escriben desde el requisito, no desde la
   implementación; no se modifican ni borran tests existentes sin que la tarea lo exija (justificar en el
   Reporte); prohibido ignore/skip/only; (d) los PDF/DOCX no se versionan (los publica `docs.yml`).
7. Actualizar las tareas pendientes `tasks/hdoc/*` que digan que el PDF/DOCX se versiona: ahora se genera
   localmente para revisar y lo publica CI.
8. Correr `docs/build-docs.sh`, `docs/build-docs.sh --check` (deben pasar) y, al final, `docs/check-drift.sh --mark`
   (crea `docs/.docs-sync`); commitear todo. Actualizar `tasks/README.md` (agregar DOCOPS-01 y QA-01).

## Criterios de aceptación
- `bash docs/build-docs.sh --check` OK; `bash docs/check-drift.sh` OK; `git ls-files 'docs/informes/*.pdf'` vacío.
- `docs/docs-map.tsv` cubre todas las carpetas de código de primer nivel del repo.
- Reporte con la tabla de discrepancias corregidas (o "sin discrepancias" justificado).
- No se toca código de producto (salvo el test de deriva OpenAPI del punto 5).

## Reporte
- **Resumen:** Implementado el estándar de documentación como código (DOCOPS-01). Se integró el kit común de documentación (`build-docs.sh`, `check-drift.sh`, workflow `.github/workflows/docs.yml`, estándar `.ai-context/docs-standard.md`). Se configuró `.gitignore` para excluir compilados PDF/DOCX de informes, creándose `docs/docs-map.tsv` con cobertura exhaustiva de todas las áreas de código del repositorio. Se auditó la vigencia de toda la documentación frente al código actual, corrigiéndose diagramas PlantUML desactualizados, rutas históricas en `.ai-context/architecture.md`, enlaces y métricas reales de pruebas en `README.md`. Se incorporó la sección 8b a `AGENTS.md` y se inicializó la sincronización con `docs/check-drift.sh --mark`.
- **Archivos:**
  - `.ai-context/docs-standard.md` (copia del estándar de documentación del ecosistema)
  - `.ai-context/architecture.md` (árbol de workspace actualizado con consolidación `worker-client/`)
  - `.github/workflows/docs.yml` (compilación y publicación CI en release `docs-latest`)
  - `.gitignore` (exclusión de `docs/informes/**/*.pdf` y `docs/informes/**/*.docx`)
  - `AGENTS.md` (sección 8b: Documentación viva y tests honestos)
  - `README.md` (enlaces de descarga en releases, explicación de compilación en CI, métricas exactas de 615 pruebas)
  - `docs/build-docs.sh` (soporte `--out DIR`, regeneración de diagramas e informes sin versionar binarios)
  - `docs/check-drift.sh` (detección de deriva de documentación)
  - `docs/docs-map.tsv` (mapeo área de código → documentación técnica/legal/diagramas)
  - `docs/.docs-sync` (marca de commit sincronizado)
  - `docs/diagramas/fuentes/*.puml` (`clases-dominio.puml`, `modelo-datos.puml`, `despliegue.puml`, `secuencia-marcado-asistencia.puml`) y sus PNG/SVG regenerados
  - `tasks/README.md` (DOCOPS-01 ✅)
  - `tasks/hdoc/task-00-docs-como-codigo.md` (reporte y estado completado)
  - `tasks/hdoc/task-02-informe-tecnico.md`, `task-03-legal-seguridad.md`, `task-04-despliegue-pruebas-usuario.md` (aclaración de PDF/DOCX compilados por CI sin versionar)
- **Comandos:**
  - `cargo fmt --all --check` ✅ limpio
  - `cargo clippy --workspace --all-targets -- -D warnings` ✅ cero advertencias
  - `cargo test --workspace` ✅ 434 pruebas pasadas:
    - `telemetry-crypto-core`: 52 pasadas
    - `agent` (`telemetry_agent` servicio background): 162 pasadas (161 unitarias + 1 integración)
    - `agent-ipc`: 25 pasadas (17 lib + 8 integración)
    - `agent-ui-core`: 15 pasadas
    - `admin-client-core`: 180 pasadas
  - `cd admin-client && npm run build && npm test` ✅ build OK, 134 pruebas pasadas (0 fallidas)
  - `cd worker-client && npm run build && npm test` ✅ build OK, 47 pruebas pasadas (0 fallidas)
  - `bash docs/build-docs.sh --check` ✅ 11 diagramas PlantUML regenerados y consistentes; sin fuentes tex pendientes
  - `bash docs/check-drift.sh` ✅ sin desfase respecto a commit marcado
- **Decisiones:**
  - Este repositorio no expone API HTTP externa (es cliente desktop Tauri + daemon Rust, la API reside en el repositorio hermano `telemetry-api`); por tanto, el requisito de OpenAPI/Swagger aplica a `telemetry-api` y no se agrega test de deriva OpenAPI aquí.
  - Se mantuvieron versionados los artefactos PNG y SVG de los diagramas PlantUML generados en `docs/diagramas/` según lo indicado en el estándar, mientras que los informes PDF/DOCX se excluyeron vía `.gitignore` para su empaquetado y publicación automática en CI.
- **Pendientes / bloqueos:** Ninguno.
- **Desviaciones del contrato:** Ninguna.

### Tabla de discrepancias auditadas y corregidas

| Documento | Discrepancia detectada | Corrección aplicada |
|:----------|:-----------------------|:-------------------|
| `docs/diagramas/fuentes/clases-dominio.puml` | Clases y enums desactualizados respecto al código v3 (`AttendanceMark`, `IpcCommand`, `BackupV2`). | Actualizado a `CanonicalMark` con campos reales (UUID, `worker_run`, `employer_rut`, `MarkSource`, `prev_hash`), comandos IPC `Request`/`Response`, `AppSnapshot` y contenedor v2 `KeyBackupFile`. |
| `docs/diagramas/fuentes/modelo-datos.puml` | Nombres de tablas SQLite desactualizados (`attendance_marks_queue`, `telemetry_offline_queue`) y modelo de backup v1 obsoleto. | Actualizado a tabla `marks` y `offline_queue` en `offline.db`, y modelo `.tkb` v2 JSON `KeyBackupFile`. |
| `docs/diagramas/fuentes/despliegue.puml` | Referencia a base de datos SQLite `queue.db`. | Corregido a `offline.db` (almacena marcas y cola de telemetría). |
| `docs/diagramas/fuentes/secuencia-marcado-asistencia.puml` | Referencia a tabla `attendance_marks_queue`. | Corregido a base SQLite `offline.db` / tabla `marks`. |
| `README.md` | Enlaces directos a archivos PDF locales inexistentes/no versionados; métricas de pruebas desactualizadas (390 Rust, 125 admin UI). | Enlaces actualizados a la release `docs-latest`, explicación del workflow CI `docs.yml` y conteo exacto de 615 pruebas (434 Rust + 134 admin UI + 47 worker UI). |
| `.ai-context/architecture.md` | Diagrama de estructura de directorios mostraba `agent/` en la raíz tras la consolidación de `INT-04`. | Actualizado el árbol para reflejar `worker-client/` con subdirectorios `ipc/`, `service/`, `src/` y `src-tauri/`. |
| `tasks/hdoc/task-02..04.md` | Indicaban que los archivos PDF/DOCX debían ser versionados y commiteados. | Actualizado para indicar que los PDF/DOCX no se versionan y son compilados en CI para la release `docs-latest`. |
