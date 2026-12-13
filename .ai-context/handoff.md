# Handoff (session / machine change)

> **Rama de trabajo desde 2026-12-13: `develop-AGENTS-skip-ci`** (ADR-0013 de `ecosistema-arquitectura`). Por la
> escasez de minutos de GitHub Actions, cada tarea sale de esa rama en `dev/<id>-<tema>`, se verifica completa en
> local (AGENTS.md §9) y se mergea con git en `develop-AGENTS-skip-ci`, con `[skip ci]` en todos los commits y sin
> PR. El dueño la pasará más adelante a `develop-AGENTS` con un PR (ahí corre Actions).


Context to resume work without losing what is not in the code. The orchestrator updates it whenever
work pauses.

Last update: 2026-10-16 08:00 — **telemetry-apps v3 and telemetry-api v3 complete** (API TASK-18…23 reviewed and merged into `develop-AGENTS`; TASK-20 and TASK-23 also got a second review by Gemini 4 Argon). Next: telemetry-web v3 (receipt verification, worker secondary login/portal, inspector portal). Pending: manual run with a display and the owner items in §4.

## 1. State

- Integration branch: **`develop-AGENTS`** (created 2026-10-11 from `dev-ecosystem/style-and-fixed-url`
  `e6b80d1`, which contained every other branch). `main`/`dev`/`develop` untouched.
- v2 (contract v2, design system pass) is complete except the known gaps listed in
  `implementation-status.md` §5; three of them are closed by v3 tasks (`tasks/README.md` §6.3).
- v3 tasks: see `tasks/README.md` §6 and `implementation-status.md` §6.

## 2. Owner decisions (2026-10-11)

1. Main use of the product = **attendance record** under Chilean law; telemetry stays as an optional
   module with the same guarantees. Don't change the admin palette or layout.
2. Port the worker app to **Tauri** with **separate processes** (closing the window keeps a background
   service running). The service keeps a visible tray icon (no invisible monitoring).
3. Robust **terms and conditions** in both apps, plus privacy policy (`docs/md/legal/`).
4. Order: `telemetry-apps` first (fully working), then `telemetry-api` (contract v3), then explain it
   on `telemetry-web` (low priority).
5. Working method: Claude documents and approves/rejects; agy implements; frequent commits; merge to
   `develop-AGENTS` when done. Claude never writes product code (`CLAUDE.md`).
6. (2026-10-18) Claude drives **two agy accounts in parallel**: Google AI Pro (`agy-pro`) and Google AI
   Plus (`agy-plus`), each in its own Docker container and worktree (`tools/orchestration/README.md`).
   Permanent and identical on the owner's three PCs; rebuild with `tools/orchestration/agy-env/setup.sh`.

## 3. Orchestrator decisions taken without the owner (review them)

| Decision | Why | Where |
|:--|:--|:--|
| Attendance is **not** zero-knowledge (server-readable) | R38 requires emailed receipts, hash verification page, reports and inspector access | `security-model.md` §9.1 |
| Marking never blocked, **even with the subscription suspended**; admin keeps read-only reports | R38 art. 38; employer must keep records available (art. 58 l) | ATT-02, BILL-04 |
| Identification = enrolled device + **PIN verified locally**; secondary = web portal login (future) | R38 art. 7 g requires two methods, one non-biometric; PIN works offline | `security-model.md` §9.2 |
| Worker status no longer depends on telemetry consent (`PENDING_TERMS`, `telemetry_status`) | A worker who rejects telemetry must still mark (ATT-07) | `domain.md` §4–5, `api-contract.md` §12 |
| Telemetry `location` requires a declared safety/legal cause; `productivity_screenshots` unavailable for remote/hybrid workers | R38 arts. 53 e, 55 a, 56 — apply the reading most protective of the worker | `marco-legal-cl.md` §6 |
| Reports are computed and exported (XLSX/PDF/DOCX) **by the server** | One implementation for admin app, portal and inspectors; R38 art. 28 | `api-contract.md` §9.4 |
| Release builds fail while legal texts contain owner placeholders | Never ship terms with `[RUT]` etc. | LEG-06 |
| The product never claims DT authorization until it exists | R38 arts. 3, 50, 58 b | LEG-07 |
| Contract v3.1: `Mark.effective_ts` (device time for offline/correction marks) and employer-qualified absences; the system never labels an absence unjustified by itself | Reports need the time that counts; an automatic "injustificada" would harm the worker | `api-contract.md` §9, ADMIN-17 |
| Legal emails go through a transactional outbox in the API (SMTP via `lettre`) | Receipts must not be lost if SMTP is down; never block the mark | `telemetry-api/ATTENDANCE.md` §8 |
| Marks older than 5 years: anonymization needs an exception to the append-only trigger → **left for the owner** | Evidence integrity vs. retention | `telemetry-api/ATTENDANCE.md` §9 |

## 4. Pending owner input

- Provider data for the legal texts (`docs/md/legal/README.md` "Pendientes del dueño").
- Legal review of `docs/md/legal/*` and of telemetry `location`/`productivity_screenshots` under R38.
- Whether/when to start DT certification + authorization (R38 arts. 64–69).
- System email account (non-personal sender) and SMTP for receipts and alerts (API `MAIL_FROM`, `SMTP_URL`).
- Review the Chilean holiday list 2024–2028 seeded by API TASK-21 (review flagged: Pueblos Indígenas day is solstice-based; election and ad-hoc holidays must be added when enacted).
- Open risk accepted for now, API TASK-37 (2026-11-05): anyone who knows an inspector's `@dt.gob.cl` address can keep that email's login locked by repeating 5 failed attempts, 1 hour at a time. Keys and active sessions survive, but a new login does not. Decide whether this needs a further mitigation.
- Decide anonymization of marks older than 5 years (API `ATTENDANCE.md` §9). API TASK-23 only purges personal email/location cause of revoked workers after 90 days; marks are never touched.

## 5. How to resume on another machine

1. `git clone … telemetry-apps && git checkout develop-AGENTS`.
2. Rust (system or rustup) with clippy + rustfmt; Node ≥ 22; WebKitGTK 4.1 on Linux for Tauri.
3. `cargo test --workspace`, `cd admin-client && npm ci && npm test && npm run build`.
4. Orchestration: run `tools/orchestration/agy-env/setup.sh` (Docker, agy containers, worktrees), then
   `agy-login pro` / `agy-login plus`. The toolchain of steps 2–3 lives in the containers, so the host
   does not need it. Details: `tools/orchestration/README.md` "Setting up a PC".

## 6. Not in the repo

| What | Where | Rebuild |
|:--|:--|:--|
| Official text of R38 (PDF) | Diario Oficial 09-05-2024, edition 43.846, CVE 2489163 | `https://www.diariooficial.interior.gob.cl/publicaciones/2024/05/09/43846/01/2489163.pdf` (needs a browser User-Agent) |
| agy logs | `~/.cache/telemetry-orchestration/logs` | not needed |
| agy containers (Pro/Plus accounts) | live copy `~/agy-multi/` (+ `.env`), wrappers `~/.local/bin/agy-pro`, `agy-plus`, `agy-login`; Google logins in Docker volumes | `tools/orchestration/agy-env/setup.sh` (versioned source), then `agy-login pro` / `agy-login plus` |
| `sqlx-cli` 0.7.4 for API agents | `~/.cache/telemetry-orchestration/tools/bin` | `cargo install sqlx-cli --version 0.7.4 --locked --no-default-features --features postgres,rustls --root ~/.cache/telemetry-orchestration/tools` |
| API test PostgreSQL | docker container `telemetry-api-pg` (127.0.0.1:5441), one DB per worktree | `telemetry-api/tools/orchestration/pg.sh` |
| `.env` files | local | copy `.env.example` |

> **2026-10-16 (original machine):** orchestration worktrees live next to the repos in `~/repositorios/` (they were on the HDD briefly). Delete a worktree's `target/`/`node_modules` once its task is merged (SSD space). API agents use the local PostgreSQL cluster on :5434 (no Docker) via `~/.cache/telemetry-orchestration/pg_local.sh`.

> **2026-10-18 (MacBook, after a reformat):** repos and worktrees live in `~/Documents/Github/` (`ta-wt-orch`, `ta-wt-pro`, `ta-wt-plus`). Builds and tests run inside the `agy-pro` / `agy-plus` containers (Rust stable, Node 24); the shared compile lock is `/locks/telemetry-heavy.lock`.

> **2026-10-19:** native mode is the default (host `agy` with the owner's main account; Plus quota too small). Containers are optional; Colima keeps only `telemetry-pg` for the API. State left on 2026-10-18 (unmerged branches in the slots) is in the orchestrator's notes; check each `*-wt-pro|plus` worktree before reusing it.

## Estado tras la sesión de integración (2026-11-28)

Integradas por Claude en `develop-AGENTS`: `dev/docops-01` + `dev/hdoc-02` (apiladas; merge `a1921a8`,
`GATES: OK`). La validación corre `cargo test --workspace` SIN `--all-features` (`VALIDATE_FEATURES=`), igual
que AGENTS.md: la feature `live-api` exige una API viva (`TELEMETRY_LIVE_API_URL`).
`dev/hdoc-03` de la sesión anterior no tenía trabajo propio. En curso (cadena agy en `../blindmetrics-apps-docs`,
Gemini, esperando cuota de agy): HDOC-03 → HDOC-04.

## 2026-12-04 — Decisiones del ecosistema

- Visión global, contratos y ADR en el repo `ecosistema-arquitectura` (fuente de verdad de los contratos; las copias en `docs/` se sincronizan, no se editan aquí).
- `rework-sistema-facturacion` se renombró a `gestion-comercial` (docs hechos; identificadores en código: REN-02/REN-03).
- Tareas nuevas derivadas en `tasks/eco/` (ver `tasks/README.md`, sección Ecosistema).
- Fase actual del dueño: núcleo de cada producto; legal, pruebas reales, interfaz y despliegue después.
