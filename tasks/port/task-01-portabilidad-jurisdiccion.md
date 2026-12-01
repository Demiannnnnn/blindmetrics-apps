# TASK-PORT-01 — Regla de portabilidad: aislar lo chileno y auditar la modularidad

**Estado:** ⬜ pendiente · **Prioridad:** P1 · **Modelo:** código (auditoría + docs; sin refactor grande)

## Contexto (decisión del dueño, 2026-12-01)
El producto debe poder llevarse a otro país sin reescribir el núcleo. Todo lo ligado a leyes o instituciones
chilenas (SII, DT/Resolución 38, Previred, AFP/Isapre/Fonasa, RUT, feriados, UF/UTM, textos legales, formatos
DTE, Código del Trabajo) debe vivir en un **paquete de jurisdicción** detrás de interfaces neutrales del núcleo
(puertos y adaptadores). Además el código debe ser modular, legible y sin duplicación.

## Qué hacer
1. **Agregar la regla al repo** (sin tocar código de producción):
   - `.ai-context/constraints.md`: nuevas reglas `PORT-01..PORT-05`:
     - PORT-01 el núcleo de dominio no importa ni nombra instituciones/leyes chilenas;
     - PORT-02 lo chileno vive en `jurisdiction-cl` (crate/paquete) o `jurisdiction/cl/` (módulo), implementando
       interfaces (traits/interfaces) definidas por el núcleo;
     - PORT-03 parámetros legales (tasas, topes, plazos, artículos, montos) como datos versionados con fecha de
       vigencia, no constantes en el código;
     - PORT-04 integraciones con instituciones = adaptadores/clientes aislados (como `sii-sdk`), nunca llamadas
       desde el dominio;
     - PORT-05 la jurisdicción se elige por configuración/organización (país), no con condicionales repartidos.
   - `AGENTS.md`: una línea en los no negociables que remita a PORT-* y a la calidad base (modular, legible).
2. **Auditoría** → `docs/md/portabilidad-auditoria.md`:
   - Inventario de cada punto donde el código depende de Chile (archivo:línea o módulo, qué institución/ley,
     si está en el núcleo o ya aislado), y de constantes legales escritas en el código.
   - Puntos de baja modularidad/legibilidad relevantes (módulos gigantes, duplicación, acoplamiento).
   - Propuesta de interfaces del núcleo (nombres neutrales, p. ej. `TaxAuthority`, `PayrollStatutoryRules`,
     `LaborInspectorate`, `NationalId`, `HolidayCalendar`) y de la estructura del paquete `jurisdiction-cl`.
3. **Plan por etapas** en la misma auditoría: lista ordenada de tareas `PORT-02..` (cada una pequeña, con
   tests existentes como red de seguridad; primero lo de mayor riesgo/beneficio). Crear los archivos de esas
   tareas en `tasks/port/` con Estado ⬜ y agregarlas a `tasks/README.md`.
4. Si la arquitectura del repo cambia en el plan, reflejarlo en `.ai-context/architecture.md` (estado objetivo,
   marcado como "objetivo") y en el diagrama de componentes `.puml` si existe.

## Fuera de alcance
- No mover código de producción en esta tarea (eso es PORT-02..). No cambiar ni borrar tests.

## Criterios de aceptación
- `constraints.md` con PORT-01..05 y `AGENTS.md` actualizado.
- `docs/md/portabilidad-auditoria.md` con inventario real (rutas verificables), interfaces propuestas y plan.
- Tareas `tasks/port/task-0N-*.md` creadas y listadas en `tasks/README.md`.
- Verificación de AGENTS.md en verde (no se tocó código, pero se corre igual).

## Reporte
_(lo completa el implementador)_
