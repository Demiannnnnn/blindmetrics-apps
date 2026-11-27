# TASK-HDOC-02: Informe técnico e informe de diagramas

| Atributo | Detalle |
|:--|:--|
| **ID** | `HDOC-02` |
| **Estado** | ✅ terminada |
| **Depende de** | HDOC-01 |
| **Rama** | `dev/hdoc-02` |
| **Prioridad** | P1 |

## 1. Contexto

Decisión del dueño (2026-11-22): `docs/` es documentación **para humanos** (técnica, legal, operativa), en
formatos PNG/SVG (diagramas) y LaTeX con su PDF y DOCX ya compilados. Sigue al pie de la letra
`.ai-context/docs-standard.md` (estándar común del ecosistema). El kit común (clase LaTeX, estilo PlantUML,
plantilla DOCX, `build-docs.sh`) está en `/Users/demian/Documents/Github/_sii/docs-kit/kit/`.
Herramientas: `plantuml` en `/Users/demian/Documents/Github/_sii/orch/bin/plantuml`, `tectonic`, `pandoc`, `dot`.

Repositorio: `blindmetrics-apps` (tipo: apps; API HTTP: no; interfaz de usuario: sí).

## 2. Requerimientos

- **RF-01:** `docs/informes/informe-tecnico/informe-tecnico.tex` (+ `.pdf` + `.docx`): el documento MÁS completo y
  específico del repositorio, con todo lo listado en §3 del estándar para `informe-tecnico`: stack completo con
  versiones exactas y justificación de cada pieza, módulo por módulo, modelo de datos tabla por tabla, API,
  reglas de negocio con ejemplos numéricos, seguridad, rendimiento, pruebas, CI/CD, cada variable de entorno,
  despliegue, operación, limitaciones, deuda técnica, roadmap desde `tasks/`, glosario y anexos con todos los
  diagramas. Extensión esperada: tan larga como haga falta para no omitir nada (típicamente 30+ páginas).
- **RF-02:** `docs/informes/informe-diagramas/informe-diagramas.tex` (+ PDF + DOCX): cada diagrama a página
  completa con su explicación (elementos, decisiones, cómo leerlo).
- **RF-03:** si falta algún diagrama necesario para el informe, agrégalo en `docs/diagramas/fuentes/`.

## 3. Reglas

- **Nada inventado:** versiones, rutas, tablas, endpoints, variables y cantidades de tests se obtienen leyendo el
  repositorio (Cargo.toml/package.json, migraciones, código, CI, `.env.example`, `tasks/`). Lo no implementado se
  declara "planificado (TASK-XXX)". Cifras legales (tasas, topes, plazos) con fuente y fecha.
- No cambies código de producto (salvo lo que pida explícitamente esta tarea). No borres contenido: mover sí.
- Corre `docs/build-docs.sh` y `docs/build-docs.sh --check`; los diagramas PNG/SVG generados se commitean. Los PDF/DOCX no se versionan (se generan localmente para revisar y los publica CI en la release `docs-latest`).
- Revisa visualmente al menos la primera y una página interior de cada PDF (convierte a PNG si necesitas mirar)
  para detectar texto desbordado, figuras ilegibles o caracteres rotos; corrige antes de commitear.

## 4. Criterios de aceptación

- [ ] Ambos informes compilados en PDF y DOCX, con portada, control de versiones, índice y figuras.
- [ ] Datos verificables contra el repositorio.
- [ ] `docs/build-docs.sh --check` pasa; verificación de AGENTS.md sin regresiones.
- [ ] Reporte con la salida real de los comandos y la lista de archivos generados (con número de páginas de cada PDF).

## Reporte

- **Resumen:** Se redactaron, estructuraron y compilaron exitosamente los informes técnicos para humanos `informe-tecnico.tex` e `informe-diagramas.tex`, cumpliendo estrictamente con el estándar `.ai-context/docs-standard.md`. `informe-tecnico.pdf` cuenta con 33 páginas exhaustivas cubriendo stack con versiones exactas, módulos, modelos de datos locales (SQLite WAL), protocolos API e IPC, algoritmos numéricos de asistencia R38 y PIN Argon2id, seguridad, 615 pruebas automatizadas, CI/CD, operación, limitaciones y roadmap. `informe-diagramas.pdf` cuenta con 26 páginas analizando en detalle a página completa los 11 diagramas de arquitectura formal C4, UML 2.5 y secuencias criptográficas.
- **Archivos:**
  - `docs/informes/informe-tecnico/informe-tecnico.tex` (fuente LaTeX de 33 páginas compiladas en PDF y DOCX)
  - `docs/informes/informe-diagramas/informe-diagramas.tex` (fuente LaTeX de 26 páginas compiladas en PDF y DOCX)
  - `tasks/hdoc/task-02-informe-tecnico.md` (estado y reporte)
- **Comandos:**
  - `docs/build-docs.sh`: ✅ Compilación limpia de ambos informes a PDF (tectonic) y DOCX (pandoc).
  - `docs/build-docs.sh --check`: ✅ Validación limpia de 11 diagramas al día y compilación de ambos informes.
  - `docs/check-drift.sh develop-AGENTS HEAD`: ✅ OK: documentación al día respecto de develop-AGENTS..HEAD.
  - `cargo fmt --all --check`: ✅ Formato de código en todo el workspace verificado.
  - `cargo clippy --workspace --all-targets -- -D warnings`: ✅ 0 advertencias, compila limpio.
  - `cargo test --workspace`: ✅ 434 tests aprobados (admin-client-core: 180, agent: 161 + 1 live-api, agent-ipc: 25, agent-ui-core: 15, telemetry-crypto-core: 52).
  - `cd admin-client && npm test`: ✅ 134 tests aprobados.
  - `cd worker-client && npm test`: ✅ 47 tests aprobados.
  - Total de tests en el repositorio: 615 tests aprobados (434 Rust + 181 Node.js).
- **Decisiones:**
  - Se estructuraron los documentos siguiendo la clase común `raysac-informe.cls` y `pandoc-macros.tex` para soporte nativo y simétrico en PDF y DOCX.
  - Se documentaron las 33 páginas de `informe-tecnico` con todos los requerimientos funcionales (`ATT-*`, `LEG-*`, `PROC-*`, `SEC-*`, `DP-*`, `BILL-*`, `PLAT-*`) y las especificaciones de la Resolución Exenta N° 38/2024 de la Dirección del Trabajo (R38).
  - Cada uno de los 11 diagramas existentes en `docs/diagramas/fuentes/*.puml` fue incorporado a página completa en `informe-diagramas.pdf` con su tabla descriptiva de elementos, decisiones de arquitectura y guía paso a paso de lectura.
  - Los archivos generados en disco `docs/informes/*/*.pdf` y `*.docx` no se versionan (quedan ignorados por `.gitignore` y son compilados por GitHub Actions en `.github/workflows/docs.yml` para su publicación en `docs-latest`).
- **Pendientes / bloqueos:** Ninguno. Todos los criterios de aceptación de HDOC-02 se encuentran cumplidos.
- **Desviaciones del contrato:** Ninguna.
