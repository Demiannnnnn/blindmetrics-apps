# TASK-PORT-01 — Regla de portabilidad: lo chileno poco acoplado + auditoría de modularidad

**Estado:** ✅ terminada · **Prioridad:** P1 · **Modelo:** código (auditoría + docs; sin refactor)

## Contexto (decisión del dueño, 2026-12-01)
El producto debe poder llevarse a otro país o adaptarse a cambios legales **sin reescribir todo**. No se busca
una modularización perfecta ni servicios aparte, sino **bajo acoplamiento**: que cambiar algo chileno (p. ej.
RUT → DNI, otra autoridad tributaria, otros feriados) sea tocar **un módulo**, no todo el proyecto. Además el
código debe ser modular, legible y sin duplicación.

**Núcleo vs. capa del país** (criterio del dueño): el **núcleo** es lo que funciona igual en cualquier país y se
reutiliza tal cual (p. ej. telemetría: recolección y análisis de métricas; ventas: productos, clientes, compras,
ventas, descuentos, inventario; remuneraciones: trabajadores, contratos, jornadas). La **capa del país** es lo
que cambia por país: autoridad tributaria (SII), impuestos y tasas (IVA), leyes laborales y su autoridad (DT/R38),
previsión (Previred/AFP/Isapre), identificación (RUT), feriados, textos legales. Portar = mismo núcleo + otra capa.

## Qué hacer
1. **Agregar la regla al repo** (sin tocar código de producción):
   - `.ai-context/constraints.md`, reglas `PORT-01..PORT-04`:
     - PORT-01 cada concepto chileno (RUT, SII, DT/Resolución 38, Previred, AFP/Isapre/Fonasa, feriados,
       UF/UTM, textos legales, DTE) se concentra en **un solo módulo** (p. ej. `jurisdiction/cl/` dentro del
       mismo crate/paquete; crate aparte solo si sale natural);
     - PORT-02 el resto del código lo usa vía un tipo o interfaz simple y neutral (p. ej. `NationalId`,
       `TaxAuthority`, `HolidayCalendar`), no repartiendo el detalle chileno;
     - PORT-03 valores legales (tasas, topes, plazos, montos) en un lugar central y fácil de cambiar
       (config/tabla con vigencia cuando aplique), no repetidos ni escritos a fuego;
     - PORT-04 integraciones con instituciones como clientes aislados (como `sii-sdk`); sin servicios/APIs
       aparte por país.
   - `AGENTS.md`: una línea en los no negociables que remita a PORT-* y a la calidad base (modular, legible).
2. **Auditoría** → `docs/md/portabilidad-auditoria.md`, corta y práctica:
   - Dónde está hoy cada concepto chileno (archivo/módulo) y **qué tan repartido** está (p. ej. "el RUT se
     valida en 14 archivos"), y valores legales escritos a fuego.
   - Puntos de baja modularidad/legibilidad relevantes (módulos gigantes, duplicación, acoplamiento fuerte).
   - Para cada punto: el cambio **mínimo** que lo deja en un solo lugar, y esfuerzo estimado (S/M/L).
3. **Plan por etapas**: tareas pequeñas `PORT-02..` ordenadas por beneficio/esfuerzo (primero lo que más se
   repite, p. ej. RUT), cada una con los tests existentes como red de seguridad. Crear sus archivos en
   `tasks/port/` con Estado ⬜ y listarlas en `tasks/README.md`. No proponer reescrituras grandes.

## Fuera de alcance
- No mover código de producción en esta tarea. No cambiar ni borrar tests. No proponer microservicios.

## Criterios de aceptación
- `constraints.md` con PORT-01..04 y `AGENTS.md` actualizado.
- `docs/md/portabilidad-auditoria.md` con rutas reales verificables y cambios mínimos propuestos.
- Tareas `tasks/port/task-0N-*.md` creadas y listadas en `tasks/README.md`.
- Verificación de AGENTS.md en verde.

## Reporte
- **Resumen:** Se incorporaron las reglas de portabilidad `PORT-01..PORT-04` en `.ai-context/constraints.md` (con la distinción núcleo portable vs. capa del país) y su referencia en los no negociables de `AGENTS.md`. Se ejecutó una auditoría verificable del código de producción de todo el workspace (`telemetry-crypto-core`, `worker-client`, `admin-client`), documentada en `docs/md/portabilidad-auditoria.md` junto con los valores legales escritos a fuego y los principales hallazgos de modularidad/duplicación. Finalmente se creó el plan incremental `PORT-02..PORT-07` en `tasks/port/` y se registró en `tasks/README.md`, sin modificar código de producción ni tests.
- **Archivos:**
  - `.ai-context/constraints.md` (sección `Portability (PORT)` con `PORT-01..PORT-04`)
  - `AGENTS.md` (línea `Portability & code quality (PORT-*)` en §3)
  - `docs/md/portabilidad-auditoria.md` (auditoría de conceptos chilenos, valores legales `PORT-03`, hallazgos de modularidad/duplicación y cambios mínimos S/M)
  - `tasks/port/task-02-identificador-nacional-jurisdiccion-cl.md`
  - `tasks/port/task-03-parametros-legales-y-reglas-cl.md`
  - `tasks/port/task-04-regiones-abreviaturas-y-catalogos-r38.md`
  - `tasks/port/task-05-textos-legales-y-build-por-jurisdiccion.md`
  - `tasks/port/task-06-descomposicion-modulos-grandes.md`
  - `tasks/port/task-07-modularidad-worker-y-formularios.md`
  - `tasks/README.md` (estado `PORT-01` ✅ y listado de `PORT-02..PORT-07`)
  - `tasks/port/task-01-portabilidad-jurisdiccion.md` (estado y reporte)
- **Comandos:**
  - `cargo fmt --all --check` ✅ limpio (código 0)
  - `cargo clippy --workspace --all-targets -- -D warnings` ✅ cero advertencias (código 0)
  - `cargo test --workspace` ✅ 434 pruebas pasadas, 0 fallidas, 0 ignoradas:
    - `admin-client-core`: 180 pasadas
    - `agent` (`telemetry-agent`): 161 unitarias + 1 integración (`cli.rs`) = 162 pasadas
    - `agent-ipc`: 17 unitarias + 8 integración (`ipc_tests.rs`) = 25 pasadas
    - `agent-ui-core`: 15 pasadas
    - `telemetry-crypto-core`: 52 pasadas
  - `cd worker-client && npm test` ✅ 47 pasadas, 0 fallidas (sin tocar `worker-client`)
  - `cd admin-client && npm ci && npm run build && npm test`: no ejecutado por regla §9 (`admin-client` no fue tocado y el worktree no tenía `node_modules`; una prueba rápida sin `npm ci` corrió 123/125 en verde y falló solo en `csp.test.mjs` por ausencia de `dist/` y en `telemetry-health.test.mjs` por importar `react` desde `src/lib/`, confirmando el hallazgo de modularidad de la auditoría).
  - `bash docs/build-docs.sh --check` ✅ 12/12 diagramas PlantUML y 4/4 informes `.tex` (PDF + DOCX) compilados y al día
  - `bash docs/check-drift.sh develop-AGENTS HEAD` ✅ `OK: documentación al día respecto de develop-AGEN..HEAD`
- **Decisiones:**
  - Se excluyeron `#[cfg(test)]`, `*_tests.rs`, `live_api_tests.rs` y `test/*.test.mjs` de los conteos de dispersión en `docs/md/portabilidad-auditoria.md` para reflejar únicamente el acoplamiento real en código de producción.
  - Se dividió el plan de ejecución en 6 tareas pequeñas (`PORT-02` a `PORT-07`, esfuerzo S/M) priorizando primero los conceptos más repartidos/duplicados (RUT/RUN → parámetros legales y TZ → catálogos/regiones/abreviaturas → textos legales/build → descomposición de monolitos), preservando el contrato HTTP v3 y el vector criptográfico `attendance-mark-v1.json`.
  - Se registró que `PORT-04` ya se cumple por diseño en `blindmetrics-apps` porque las apps desktop solo consumen `telemetry-api` (sin clientes directos a instituciones chilenas ni APIs aparte por país).
- **Pendientes / bloqueos:** Ninguno.
- **Desviaciones del contrato:** Ninguna.
