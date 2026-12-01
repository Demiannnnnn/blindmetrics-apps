# TASK-PORT-01 — Regla de portabilidad: lo chileno poco acoplado + auditoría de modularidad

**Estado:** ⬜ pendiente · **Prioridad:** P1 · **Modelo:** código (auditoría + docs; sin refactor)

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
_(lo completa el implementador)_
