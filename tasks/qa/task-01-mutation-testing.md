# TASK-QA-01 — Mutation testing: ¿los tests detectan errores de verdad?

**Estado:** ✅ (Rust 2026-12-11; TypeScript de `admin-client` 2026-12-12; `worker-client` pendiente) · **Depende de:** DOCOPS-01 · **Decisión del dueño:** 2026-11-27 · **Modelo:** código

## Por qué
Si el agente que implementa también escribe los tests, estos pueden validar lo que el código hace y no lo
que debería hacer. El mutation testing introduce errores pequeños en el código y verifica que algún test
falle; un mutante que sobrevive ("missed") es un hueco real en los tests.

## Herramientas (aprobadas por el dueño)
- Rust: `cargo-mutants` (herramienta del host, NO dependencia del proyecto). Config en `.cargo/mutants.toml`.
- TypeScript: `@stryker-mutator/core` + runner de vitest (o el del repo) como **devDependencies** en `web/`,
  config `web/stryker.config.mjs` con `incremental: true`.
- Python (si existiera): `mutmut`.

## Qué hacer
1. Configurar la herramienta acotada a los módulos de **lógica de dominio** (cálculos, validaciones, reglas de
   negocio, authz, parsers); excluir código generado, main/bootstrap, UI puramente visual y migraciones.
2. Correr la línea base (`cargo mutants -j 2 --timeout 120` / `npx stryker run`). Guardar el resumen en
   `docs/md/mutation-baseline.md` (fecha, herramienta y versión, alcance, total, caught, missed, timeout,
   score) y la lista de mutantes que sobreviven.
3. Por cada mutante sobreviviente relevante: agregar o fortalecer un test **derivado del requisito**
   (`.ai-context/domain.md`, la tarea original, la ley o la spec), nunca cambiando la lógica para que el test
   pase. Si un mutante es equivalente (no cambia el comportamiento), anotarlo como tal.
4. Meta: score ≥ 80 % en los módulos de dominio (o explicar por qué no en el Reporte).
5. Workflow `.github/workflows/mutation.yml` **solo** `workflow_dispatch` (no en cada push: minutos de Actions).
6. Agregar al `informe-pruebas` (si existe; si no, a la tarea HDOC-04) una sección "Mutation testing" con
   los resultados reales, y el comando a `AGENTS.md`.

## Tests congelados
(ninguno: esta tarea solo agrega tests; no modifica asserts existentes salvo para fortalecerlos)

## Criterios de aceptación
- Línea base y resultado final documentados con números reales; tests nuevos verdes; lints/fmt OK.
- Ningún cambio de lógica de producción (si un mutante revela un bug real, se reporta y se arregla con un
  commit aparte `fix:` explicado en el Reporte).

## Reporte
**2026-12-11, rama `dev/qa-01`.** Detalle completo en [`docs/md/mutation-baseline.md`](../../docs/md/mutation-baseline.md).

| Paquete | Línea base | Final | Sobreviven |
|---|---:|---:|---:|
| `telemetry-crypto-core` | 78,6 % | **96,1 %** | 16 |
| `agent-ipc` | 67,2 % | **91,8 %** | 5 |

- **Config:** se reutilizó `.cargo/mutants.toml` de la rama `dev-agents/qa-01` (commit `b5500ec`), sin cambios de
  alcance. De esa rama no se tomó la parte de Stryker (configs y devDependencies en los clientes): queda pendiente.
- **Tests nuevos (42):** `telemetry-crypto-core/tests/mutation_validation_test.rs` (17),
  `telemetry-crypto-core/tests/mutation_secrets_test.rs` (10), `worker-client/ipc/tests/mutation_ipc_test.rs` (15).
  Cada uno sale de un requisito (dominio, spec o documentación del módulo); ninguno cambia asserts existentes.
- **Sobrevivientes:** 17 equivalentes o inalcanzables, 3 en código de macOS/Windows que no compila en Linux y 1
  por costo (`backup.rs:145`, exigiría PBKDF2 con 10 000 000 iteraciones). Todos clasificados en el documento.
- **Lógica de producción:** sin cambios; no apareció un error real, así que no hay commit `fix:`.
- **Workflow:** `.github/workflows/mutation.yml`, solo `workflow_dispatch`, sube `mutants.out` como artefacto.
- **Pendiente:** `agent` y `admin-client-core` necesitan GTK/WebKitGTK y no compilaron en el equipo de esta
  medición; se miden con `mutation.yml` (que solo se puede lanzar cuando el archivo esté en la rama por
  defecto). Stryker para `admin-client` y `worker-client` no se hizo: instalar sus devDependencies
  requiere visto bueno. Ambos quedan como tareas humanas en `task-pending-raysac`.
- **Docs:** `docs/md/mutation-baseline.md` (nuevo) y `README.md`. `AGENTS.md` §11 e `informe-pruebas` son
  archivos protegidos: el texto propuesto está al final de `mutation-baseline.md` y quedó como tarea humana.

**2026-12-12, rama `dev-agents/qa-01-ts` (parte TypeScript, `admin-client`).** El dueño aprobó el 2026-12-12
agregar Stryker como devDependency de `admin-client`; `worker-client` sigue sin decisión.

| Módulo (`admin-client/src/lib`) | Línea base | Final | Sobreviven |
|---|---:|---:|---:|
| `schedule.ts` | 33,1 % | **94,6 %** | 20 |
| `errors.ts` | 52,8 % | **99,2 %** | 1 |
| `vault.ts` | 70,5 % | **99,2 %** | 1 |
| `subscription.ts` | 79,0 % | **99,0 %** | 1 |
| `portalAccess.ts` | 86,7 % | 86,7 % | 17 |
| `reports.ts` | 84,0 % | 84,0 % | 49 |
| `telemetryHealth.ts` | 81,2 % | 81,2 % | 16 |
| `attendance.ts` | 70,9 % | 70,9 % | 231 |
| **Total (2044 mutantes)** | **66,8 %** | **83,6 %** | **336** |

- **Herramienta:** `@stryker-mutator/core` 10.1.1 (devDependency), runner `command` con `node --test`, porque el
  repositorio no usa vitest ni jest. Config `admin-client/stryker.config.mjs` (`incremental: true`,
  `inPlace: true`, `mutate: src/lib/*.ts`, sin componentes React). `inPlace` es necesario porque varios tests
  leen el catálogo Rust con rutas relativas que no existen en un sandbox; si una corrida se corta a medias,
  `git checkout -- admin-client/src admin-client/test` deja todo como estaba. Una corrida completa toma unos
  30 minutos con `--concurrency 4`. `employer.ts` y `rut.ts` son reexportaciones y no generan mutantes.
- **Tests nuevos (39):** `admin-client/test/schedule-mutation.test.mjs` (24: validación de la jornada pactada,
  grilla del editor, fechas y horas, desconexión, etiquetas del servidor) y
  `admin-client/test/vault-subscription-errors-mutation.test.mjs` (15: Master Password, respaldo, huellas,
  pantalla de bloqueo, URL del portal, banner de prueba y mensajes de error). Salen de ATT-11, CT art. 152
  quáter J, RF-ADMIN-12-2, SEC-17, TASK-ADMIN-11 y RF-INT-02-2; ninguno cambia asserts existentes. Suite de
  `admin-client`: 190 tests en verde; `npm run build` OK.
- **Sobrevivientes de los módulos trabajados (23), todos equivalentes o inalcanzables:** anclas `^`/`$` de
  regex cubiertas por otra validación, `.trim()`/`.slice(0, 10)` redundantes, el atajo `span === 0` (el cálculo
  da 0 igual), la condición de colación con un extremo vacío (el intervalo inválido ya vale 0), el nombre
  `Día n` dentro de `validateScheduleInput` (un día inválido sale antes por `continue`), `!v.valid || v.error`
  (un resultado inválido siempre trae mensaje), `asError` con valores no objeto y el `|| []` de
  `shortFingerprint` (nunca es null con texto no vacío).
- **Bajo 80 %:** `attendance.ts` (70,9 %) no se trabajó en esta pasada para cuidar la cuota; queda para una
  tarea técnica aparte. El total del alcance sí supera la meta.
- **Lógica de producción:** sin cambios; no apareció un error real.
- **Workflow:** `.github/workflows/mutation.yml` suma la opción `admin-client` (job `StrykerJS`, solo
  `workflow_dispatch`, sube `admin-client/reports/mutation` como artefacto); `all` corre Rust y Stryker.
- **npm audit:** producción 0 vulnerabilidades. En dependencias de desarrollo Stryker agrega 4 moderadas
  (minimatch, qs, launch-editor y otra transitiva); las 2 altas que ya había (vite, source-map-js) no cambian.
- **Docs protegidos (texto propuesto, lo aplica una persona):**
  - `docs/md/mutation-baseline.md`, sección nueva "TypeScript (admin-client, StrykerJS)": la tabla de arriba,
    fecha 2026-12-12, herramienta y versión, comando `cd admin-client && npx stryker run` y la lista de
    sobrevivientes equivalentes de este Reporte.
  - `AGENTS.md` §11, agregar: "Mutation testing TypeScript: `cd admin-client && npx stryker run` (unos 30 min;
    corre en el lugar, no editar `src/lib` ni `test` mientras corre)."
  - `informe-pruebas`, sección "Mutation testing": agregar la fila de `admin-client` con 66,8 % → 83,6 %
    (2044 mutantes, 336 sobreviven).

**2026-12-12, rama `dev-agents/qa-01-attendance` (segunda pasada TypeScript, `attendance.ts`).** El dueño pidió
subir `attendance.ts`, que quedó bajo 80 % en la pasada anterior.

| Módulo (`admin-client/src/lib`) | Antes | Después | Sobreviven |
|---|---:|---:|---:|
| `attendance.ts` (795 mutantes) | 70,9 % | **91,3 %** | 69 |
| **Total del alcance (2044 mutantes)** | 83,6 % | **91,5 %** | 174 |

- **Tests nuevos (23):** `admin-client/test/attendance-mutation.test.mjs`. Cubren los formateadores R38 (fecha
  ilegible, zona horaria inválida, día del servidor sin conversión), las etiquetas en español, el formulario de
  corrección (largo del motivo tras recortar, marca original en MODIFY, zona horaria del trabajador, la corrección
  solo favorece al trabajador y el empate se permite), los errores del servidor, la hora del equipo, el formulario
  de ausencia y `zonedLocalToUtcIso` (fecha u hora vacías, formatos anclados, cada parte fuera de rango, fechas
  imposibles, cambios de horario de Chile y zona horaria recortada). Salen de R38 arts. 8, 27.1, 28 g y 39 a 41,
  api-contract §9 v3.1 y RF-ADMIN-15-5, 17, 18-3/4 y 21-1. Suite de `admin-client`: 213 tests en verde;
  `npm run build` OK.
- **Sobrevivientes (69), equivalentes o inalcanzables:** los 24 cambios aritméticos en los puntos de muestreo de
  `zonedLocalToUtcIso` (los demás puntos ya traen los dos desfases de Chile), las condiciones parciales de
  `matchesZoned` y del rango (`h < 0`, `min < 0` y `s < 0` no pasan la regex), los `?? ''` de
  `getDateStringInTimezone`, el atajo `typeof === 'string'` antes de `new Date`, la caché de formateadores, el
  desempate por índice del orden de alertas (el `sort` de V8 ya es estable) y la regex final sin `$`.
- **Lógica de producción:** sin cambios; no apareció un error real.
- **Docs protegidos (texto propuesto):** en `docs/md/mutation-baseline.md`, la fila de `attendance.ts` pasa a
  70,9 % → 91,3 % y el total de `admin-client` a 66,8 % → 91,5 % (2044 mutantes, 174 sobreviven); lo mismo en la
  sección "Mutation testing" de `informe-pruebas`.
