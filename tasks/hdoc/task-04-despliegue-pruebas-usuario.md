# TASK-HDOC-04: Despliegue/integración, pruebas y manual de usuario

| Atributo | Detalle |
|:--|:--|
| **ID** | `HDOC-04` |
| **Estado** | ✅ terminada |
| **Depende de** | HDOC-01 |
| **Rama** | `dev/hdoc-04` |
| **Prioridad** | P1 |

## 1. Contexto

Decisión del dueño (2026-11-22): `docs/` es documentación **para humanos** (técnica, legal, operativa), en
formatos PNG/SVG (diagramas) y LaTeX con su PDF y DOCX ya compilados. Sigue al pie de la letra
`.ai-context/docs-standard.md` (estándar común del ecosistema). El kit común (clase LaTeX, estilo PlantUML,
plantilla DOCX, `build-docs.sh`) está en `/Users/demian/Documents/Github/_sii/docs-kit/kit/`.
Herramientas: `plantuml` en `/Users/demian/Documents/Github/_sii/orch/bin/plantuml`, `tectonic`, `pandoc`, `dot`.

Repositorio: `blindmetrics-apps` (tipo: apps; API HTTP: no; interfaz de usuario: sí).

## 2. Requerimientos

- **RF-01:** `docs/informes/documento-despliegue/` (.tex+.pdf+.docx) según §3 (infraestructura, variables y secretos, primer despliegue, migraciones, respaldos, monitoreo, rollback, runbook).
- **RF-02:** `docs/informes/informe-pruebas/` (.tex+.pdf+.docx): estrategia, suites, cobertura por módulo, casos críticos, CI y resultados REALES (corre las suites y pega cifras reales).
- **RF-03:** `docs/informes/manual-usuario/` (.tex+.pdf+.docx): por rol y tarea, con diagramas de flujo de pantalla; si puedes generar capturas reales del producto en local, úsalas.

## 3. Reglas

- **Nada inventado:** versiones, rutas, tablas, endpoints, variables y cantidades de tests se obtienen leyendo el
  repositorio (Cargo.toml/package.json, migraciones, código, CI, `.env.example`, `tasks/`). Lo no implementado se
  declara "planificado (TASK-XXX)". Cifras legales (tasas, topes, plazos) con fuente y fecha.
- No cambies código de producto (salvo lo que pida explícitamente esta tarea). No borres contenido: mover sí.
- Corre `docs/build-docs.sh` y `docs/build-docs.sh --check`; los diagramas PNG/SVG generados se commitean. Los PDF/DOCX no se versionan (se generan localmente para revisar y los publica CI en la release `docs-latest`).
- Revisa visualmente al menos la primera y una página interior de cada PDF (convierte a PNG si necesitas mirar)
  para detectar texto desbordado, figuras ilegibles o caracteres rotos; corrige antes de commitear.

## 4. Criterios de aceptación

- [ ] Documentos compilados en PDF y DOCX y enlazados desde la tabla Documentación del README.
- [ ] `docs/build-docs.sh --check` pasa; verificación de AGENTS.md sin regresiones.
- [ ] Reporte con la salida real de los comandos y la lista de archivos generados (con número de páginas de cada PDF).

## Reporte

**Qué se hizo.** Se escribieron el documento de despliegue, el informe de pruebas y el manual de usuario (LaTeX, con PDF y DOCX generados localmente y sin versionar), cuatro diagramas nuevos
(PlantUML con SVG y PNG versionados), 24 capturas de la interfaz real con datos ficticios y el script que las genera. Los tres informes se enlazan desde la tabla *Documentación* del README
(estado de las tres filas cambiado a "Disponible (HDOC-04)"). La rama `wip/hdoc-04-old` solo contenía trabajo de HDOC-01, así que no hubo nada que reutilizar. No se tocó código de producto ni los textos de `docs/md/legal/`.

**Archivos creados o modificados.**

| Archivo | Páginas del PDF |
|:--|:--:|
| `docs/informes/documento-despliegue/documento-despliegue.tex` (+ `.pdf` y `.docx` no versionados) | 21 |
| `docs/informes/informe-pruebas/informe-pruebas.tex` (+ `.pdf` y `.docx` no versionados) | 15 |
| `docs/informes/manual-usuario/manual-usuario.tex` (+ `.pdf` y `.docx` no versionados) | 28 |
| `docs/informes/manual-usuario/capturas/*.png` (12 de la consola del administrador y 12 de la aplicación del trabajador) y `capturas/generar-capturas.mjs` | -- |
| `docs/diagramas/fuentes/{flujo-liberacion,pantallas-trabajador,pantallas-administrador,piramide-pruebas}.puml` y sus `svg/` y `png/` | figuras |
| `docs/docs-map.tsv` (los diagramas nuevos se asocian a su código), `docs/.build-hashes`, `README.md` (3 celdas de estado) | -- |
| `tasks/hdoc/task-04-despliegue-pruebas-usuario.md` (Estado y Reporte) | -- |

**Verificación (2026-12-01, macOS arm64 26.5.2, `rustc` 1.99.1, Node 26.12.1, npm 11.20.0, rama `dev/hdoc-04`).**

| Comando | Resultado |
|:--|:--|
| `cargo fmt --all --check` | exit 0, sin diferencias |
| `cargo clippy --workspace --all-targets -- -D warnings` | exit 0, sin advertencias (aviso de Cargo: el crate transitivo `block` 0.1.6 tiene código que una versión futura de Rust rechazará) |
| `cargo test --workspace` | exit 0, 434 aprobadas, 0 fallidas, 0 ignoradas: crypto-core 52, agent 161 + 1 (`cli`), agent-ipc 17 + 8, agent-ui-core 15, admin-client-core 180 |
| `cd admin-client && npm run build` / `npm test` | build correcto / 134 aprobadas, 0 fallas |
| `cd worker-client && npm run build` / `npm test` | build correcto / 47 aprobadas, 0 fallas |
| `docs/build-docs.sh` y `docs/build-docs.sh --check` | exit 0: "toda la documentación generada está al día y se regenera sin errores" (16 diagramas, 7 informes) |
| `docs/check-drift.sh develop-AGENTS HEAD` | exit 0: documentación al día |

No se ejecutó `npm ci` (reinstala `node_modules` y el entorno no garantiza red); se usaron las dependencias ya instaladas. El código de producto no cambió en esta tarea, por lo que las cifras de Rust y TypeScript coinciden con las de HDOC-03.

**Revisión visual.** Se convirtieron a PNG la portada y varias páginas interiores de los tres PDF. Se corrigieron: figuras anchas ilegibles (el diagrama de despliegue y los dos recorridos de pantallas se rotan 90 grados en página propia),
columnas demasiado angostas en tablas, nombres de pruebas y de variables que se salían del margen (puntos de corte en `::` y `_`), un término del glosario que se superponía, y encabezados separados de su tabla (se fijaron las tablas con `[H]`).
Se comprobó que los DOCX no contienen macros de LaTeX sin convertir y que incluyen las imágenes.

**Decisiones.**
- *Capturas.* La consola del administrador se capturó con `VITE_DEMO_MODE=true` (almacén ficticio del propio producto). El producto no trae datos de demostración de asistencia para el trabajador (PLAT-02), así que `generar-capturas.mjs` inyecta un sustituto de la capa `invoke` de Tauri con respuestas inventadas; la interfaz es la real, los datos son ficticios y el manual lo declara en el aviso inicial y en su apéndice.
  El script usa Chrome con `--no-sandbox` solo para abrir páginas locales propias. Los PNG pesan entre 17 y 152 kB cada uno.
- *Cobertura.* No se midió cobertura de líneas (no hay `cargo-llvm-cov` y ninguna tarea la pide). El informe de pruebas entrega cantidad de pruebas por módulo y lo declara. Las pruebas de mutación figuran como "planificado (TASK-QA-01)".
- *Despliegue.* El repositorio no contiene infraestructura de servidor: el documento describe GitHub Actions, las compuertas de compilación, los datos locales y los runbooks, y marca como *Servidor* todo lo que pertenece a `telemetry-api` y `telemetry-web` (no se pudo leer los repositorios hermanos). No se ejecutó `release.yml`.
- *Firma de Windows.* Se verificó contra la documentación de Tauri 2 (consultada el 2026-12-01) que hace falta importar el certificado y fijar `bundle.windows.certificateThumbprint` o `signCommand`; ninguno está en el repositorio, por lo que se declara brecha D-01 y no se afirma que los instaladores queden firmados.
- *Registro de los diagramas nuevos.* `docs-map.tsv` se amplió para que un cambio en `.github/workflows/`, `worker-client/src/` o `admin-client/src/` marque como desfasado el diagrama correspondiente.

**Pendientes y hallazgos (no se corrigieron: fuera de alcance).**
1. *Bloqueo de producción:* las compilaciones `release` fallan mientras los tres textos legales conserven marcadores (LEG-06; verificado en TASK-INT-07 con salida 101). Decisión del dueño.
2. *README:* dice "PIN personal de 4 dígitos", pero el código y SEC-20 exigen 6 a 8 (`telemetry-crypto-core::pin`, `MIN_PIN_LEN = 6`, `MAX_PIN_LEN = 8`); también cita `echarts ^5.5.0` y `qrcode.react ^3.1.0` cuando los `package.json` dicen `^6.1.0` y `^4.2.0`. Los documentos nuevos usan los valores del código.
3. *Autoarranque del servicio:* la especificación del trabajador (§0) lo pide; una búsqueda en el código no encuentra ninguna implementación (brecha D-06 del documento de despliegue).
4. `.env.example` lista `ADMIN_API_URL`, `VITE_API_URL` y `ADMIN_AUTO_LOCK_MINUTES`, que ningún código lee. El bloqueo automático de la consola ofrece 5, 10, 15 o 30 minutos, no 1 a 60 como dice la especificación.
5. El informe de diagramas (HDOC-02) no incluye los cuatro diagramas nuevos; conviene agregarlos cuando se actualice.
6. Las capturas muestran los textos legales en borrador (con marcadores) tal como están en el repositorio.

**Desviaciones del contrato:** ninguna.

> **Trabajo previo (2026-11-23, interrumpido por cuota):** rama `wip/hdoc-04-old` (`git log -p develop-AGENTS..wip/hdoc-04-old`). Reutiliza lo que siga siendo correcto respecto del código actual; no lo copies a ciegas.
