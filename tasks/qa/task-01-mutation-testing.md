# TASK-QA-01 — Mutation testing: ¿los tests detectan errores de verdad?

**Estado:** ✅ (Rust; TypeScript pendiente) · **Depende de:** DOCOPS-01 · **Decisión del dueño:** 2026-11-27 · **Modelo:** código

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
