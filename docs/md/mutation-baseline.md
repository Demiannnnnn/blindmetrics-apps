# Mutation testing — línea base y resultado (TASK-QA-01)

**Fecha:** 2026-12-11 · **Herramienta:** cargo-mutants 27.1.0 · **Compilador:** rustc 1.97.0 (Linux x86_64)
· **Configuración:** [`.cargo/mutants.toml`](../../.cargo/mutants.toml)

## Qué mide

cargo-mutants introduce errores pequeños en el código (cambia un `>` por `>=`, borra un `!`, hace que una
función devuelva un valor fijo) y corre las pruebas. Si alguna prueba falla, el mutante queda **detectado**
(`caught`). Si todas pasan, el mutante **sobrevive** (`missed`): es un error que las pruebas no notarían.
Un `timeout` (el mutante deja un ciclo infinito) también cuenta como detectado. Los mutantes que no
compilan (`unviable`) no cuentan.

**Score = (caught + timeout) / (caught + timeout + missed).** Meta de la tarea: ≥ 80 % en los módulos de
dominio.

## Alcance

Solo lógica de dominio, según `examine_globs` de `.cargo/mutants.toml`:

| Paquete | Archivos examinados |
|---|---|
| `telemetry-crypto-core` | `src/**/*.rs` salvo `error.rs` |
| `agent-ipc` | `worker-client/ipc/src/**/*.rs` |
| `agent` | `service/src/attendance/**`, `consent.rs`, `legal.rs`, `state.rs` |
| `admin-client-core` | `src-tauri/src/commands/{attendance,reports,workers,employer,subscription}.rs` |

Quedan fuera `main.rs`, `build.rs`, los archivos de pruebas y las implementaciones de `Debug`.

## Comando

```bash
cargo mutants -j 2 --timeout 120 -p telemetry-crypto-core \
  --cargo-arg='--config=profile.dev.package."*".opt-level=3'
cargo mutants -j 2 --timeout 60 -p agent-ipc \
  --cargo-arg='--config=profile.dev.package."*".opt-level=3'
```

El argumento `opt-level=3` solo optimiza las dependencias (Argon2 y PBKDF2 son lentos sin optimizar); no
cambia el código examinado. En GitHub se corre a mano con el workflow `mutation.yml`
(Actions → Mutation testing → Run workflow), que sube `mutants.out` como artefacto.

## Resultados

| Paquete | Corrida | Total | Caught | Missed | Timeout | Unviable | Score |
|---|---|---:|---:|---:|---:|---:|---:|
| `telemetry-crypto-core` | Línea base | 487 | 321 | 88 | 3 | 75 | **78,6 %** |
| `telemetry-crypto-core` | Final | 487 | 391 | 16 | 5 | 75 | **96,1 %** |
| `agent-ipc` | Línea base | 77 | 35 | 20 | 6 | 16 | **67,2 %** |
| `agent-ipc` | Final | 77 | 49 | 5 | 7 | 16 | **91,8 %** |
| `agent` | — | — | — | — | — | — | sin medir |
| `admin-client-core` | — | — | — | — | — | — | sin medir |

`agent` y `admin-client-core` dependen de GTK y WebKitGTK (Tauri y la bandeja del sistema). El equipo
donde se hizo esta medición no tiene esas bibliotecas, así que no compilan ahí. Se miden con
`mutation.yml`, que instala las mismas dependencias que `ci.yml`. Esa medición queda pendiente.

No se cambió lógica de producción y no apareció ningún error real: todos los mutantes que sobrevivieron
en la línea base eran huecos de las pruebas o mutantes equivalentes.

## Pruebas nuevas

Cada prueba sale de un requisito escrito (dominio, ley, spec o documentación del propio módulo), no del
código actual.

| Archivo | Pruebas | Qué fija |
|---|---:|---|
| `telemetry-crypto-core/tests/mutation_validation_test.rs` | 17 | Rangos de latitud, longitud y precisión de una marca; timestamps canónicos; RUT corto o fuera de rango y su formato; detección de marcadores en textos legales; categorías contra `domain.md` §6; compromiso y código de seguridad con valores conocidos; límite exacto de 4096 bytes del QR; sal e info de HKDF; cifrado de texto vacío |
| `telemetry-crypto-core/tests/mutation_secrets_test.rs` | 10 | Límites de Argon2 del PIN (memoria, tiempo, paralelismo, sal) con un oráculo independiente; respaldo v1 (frase de 12 caracteres, iteraciones fuera de rango); tamaño máximo exacto de 64 KiB del respaldo; versión 19 por defecto de Argon2; contraseña maestra de 1024 bytes |
| `worker-client/ipc/tests/mutation_ipc_test.rs` | 15 | Tamaño máximo de trama de 1 MiB y su codificación exacta; lectura de cabecera por partes y fin de archivo; `is_ok`/`is_err`; carpeta del socket según variables de entorno; nombre de usuario saneado; errores del cliente (`PROTOCOL_MISMATCH`, `BUSY`, `UNAUTHORIZED`) y suscripción que ignora tramas que no son eventos |

## Mutantes que siguen vivos

### `telemetry-crypto-core` (16)

| Ubicación | Mutación | Clasificación | Motivo |
|---|---|---|---|
| `jurisdiction/cl/rut.rs:187` | borra el brazo `11 => '0'` | Equivalente | Cae en `_ => '0'`, mismo resultado |
| `jurisdiction/cl/rut.rs:189` | guarda `n < 10` → `true` | Equivalente | 10 y 11 ya se resolvieron en brazos anteriores |
| `jurisdiction/cl/rut.rs:189` | `<` → `<=` | Equivalente | Mismo motivo |
| `jurisdiction/cl/rules.rs:59` | `<` → `==` | Inalcanzable | Bloque `const _: () = {…}` que se evalúa al compilar; ninguna prueba en tiempo de ejecución lo recorre |
| `jurisdiction/cl/rules.rs:59` | `<` → `>` | Inalcanzable | Mismo bloque |
| `jurisdiction/cl/rules.rs:61` | `>` → `<` | Inalcanzable | Mismo bloque |
| `pin.rs:75` (×2) | `RawIdDigits::canonical_format` devuelve `""` o `"xyzzy"` | Equivalente | Función privada que nadie llama |
| `pin.rs:223` | `\|\|` → `&&` en el límite inferior de tiempo | Equivalente | Un costo de tiempo 0 igual lo rechaza `argon2::Params::new`, y `verify` devuelve `false` |
| `pin.rs:237` | guarda de largo del hash → `true` | Equivalente | La comparación en tiempo constante de dos largos distintos ya da `false` |
| `legal.rs:74`, `:85` | `+` → `*` al reanudar la búsqueda | Equivalente | Reanuda una posición antes; el texto entre corchetes no puede contener `[`, así que no aparece otro marcador |
| `legal.rs:101` (×2) | `+` → `-` / `*` al reanudar la búsqueda | Equivalente | Mismo motivo |
| `legal.rs:81` | `\|\|` → `&&` en la exclusión de `[x]` | Equivalente | `[x]` empieza en minúscula y la regla 3 igual lo descarta |
| `backup.rs:145` | `>` → `>=` en el tope de 10 000 000 iteraciones | Costo | Matarlo exige correr PBKDF2 con 10 000 000 iteraciones en una prueba; `> → ==` sí queda detectado |

### `agent-ipc` (5)

| Ubicación | Mutación | Clasificación | Motivo |
|---|---|---|---|
| `transport.rs:45` | borra `!` (macOS, `TMPDIR`) | No compilado en Linux | Bloque `#[cfg(target_os = "macos")]` |
| `transport.rs:55`, `:60` | borra `!` (Windows, `LOCALAPPDATA` y `TEMP`) | No compilado en Linux | Bloque `#[cfg(target_os = "windows")]` |
| `transport.rs:191` | `&` → `\|` / `^` en `mode & 0o077` | Equivalente | El resultado final es 0o700 en ambos casos; solo cambia si se llama a `set_permissions` de más |

Los tres de `transport.rs` que dependen del sistema solo se pueden matar con pruebas en macOS y Windows
(brecha P-04 del informe de pruebas).

## Cómo repetir

1. `cargo install cargo-mutants --locked` (herramienta del equipo, no dependencia del proyecto).
2. Correr el comando de arriba desde la raíz del repo. La salida queda en `mutants.out/` (ignorada por git).
3. Comparar `mutants.out/missed.txt` con las tablas de esta página: un sobreviviente nuevo que no esté aquí
   es un hueco de pruebas o un cambio de comportamiento.

## Texto propuesto para archivos protegidos

`AGENTS.md` y `docs/informes/` son de solo lectura para los agentes (`AGENTS.md` §6), así que estos cambios
quedan para el dueño.

**`AGENTS.md` §11, al final del bloque de comandos:**

```bash
# mutation testing (TASK-QA-01): host tool, not a project dependency; see docs/md/mutation-baseline.md
cargo install cargo-mutants --locked
cargo mutants -j 2 --timeout 120 -p telemetry-crypto-core   # or -p agent-ipc, agent, admin-client-core
```

**`docs/informes/informe-pruebas/informe-pruebas.tex`**, tres cambios:

1. En el resumen, antes del párrafo "Lo que falta", agregar un párrafo y cambiar "ni pruebas de mutación
   (planificadas en TASK-QA-01)" por "ni pruebas de mutación de `agent` y `admin-client-core`":

```latex
\textbf{Pruebas de mutación.} \texttt{telemetry-crypto-core} detecta el 96,1\,\% de los mutantes y \texttt{agent-ipc} el 91,8\,\% (sección~\ref{sec:mutacion}).
```

2. Reemplazar la subsección "Pruebas de mutación" (hoy dice "Planificado") por:

```latex
\subsection{Pruebas de mutación}
\label{sec:mutacion}
TASK-QA-01 midió con \texttt{cargo-mutants} 27.1.0 (2026-12-11) si las pruebas detectan errores pequeños introducidos a propósito en la lógica de dominio.
Un mutante \emph{detectado} hace fallar alguna prueba; uno que \emph{sobrevive} es un error que las pruebas no notarían. La meta es detectar al menos el 80\,\%.

\begin{table}[H]
\centering
\begin{tabular}{lrrrr}
\toprule
\rowcolor{raysacrow}
\textbf{Paquete} & \textbf{Mutantes} & \textbf{Sobreviven} & \textbf{Antes} & \textbf{Después} \\
\midrule
\texttt{telemetry-crypto-core} & 412 & 16 & 78,6\,\% & 96,1\,\% \\
\texttt{agent-ipc} & 61 & 5 & 67,2\,\% & 91,8\,\% \\
\bottomrule
\end{tabular}
\caption{Mutantes que compilan, sobrevivientes finales y porcentaje detectado antes y después de QA-01.}
\label{tab:mutacion}
\end{table}

Para subir las cifras se agregaron 42 pruebas derivadas de requisitos (rangos de coordenadas, límites de Argon2 y de los respaldos, tamaño máximo de trama del canal local, errores del cliente IPC).
No se cambió código de producción ni apareció un error real. De los 21 mutantes que sobreviven, 17 son equivalentes o inalcanzables (no cambian el comportamiento), 3 están en código de macOS o Windows que no se compila en Linux, y 1 exigiría correr PBKDF2 con 10~millones de iteraciones.
La lista completa está en \texttt{docs/\allowbreak{}md/\allowbreak{}mutation-baseline.md}.
\texttt{agent} y \texttt{admin-client-core} necesitan GTK para compilar y quedan por medir con el flujo manual \texttt{mutation.yml}.
```

3. Reemplazar la fila P-02 de la tabla de brechas por:

```latex
P-02 & Las pruebas de mutación cubren \texttt{telemetry-crypto-core} y \texttt{agent-ipc}; \texttt{agent} y \texttt{admin-client-core} no tienen cifra. & Baja & Correr \texttt{mutation.yml} para esos dos paquetes. \\
```
