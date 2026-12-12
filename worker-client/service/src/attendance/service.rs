//! Attendance service: the only code path that creates marks (ATT-01) and the owner of the local
//! journal, the mark queue, terms acceptance, the PIN and the local attendance notices.
//!
//! Network calls use the worker session with single-flight refresh (SEC-14). No telemetry state
//! is read anywhere in this file (ATT-07).

mod lifecycle;
mod marks_ops;
mod pin_ops;
mod queries;
mod reminder_ops;

use super::journal::StoredMark;
use super::reminders::{self, AgreedTimes};
use super::{
    format_ts, parse_ts, AttendanceNotice, Clock, LocationProvider, MarkJournal, Notifier, OpError,
    PinAttempts,
};
use crate::api::client::{
    ApiClient, CredentialEvent, MarkRequest, MarkResponse, TermsAcceptanceRequest,
};
use crate::background::worker::{EngineCommand, EngineSnapshot};
use crate::credentials::CredentialStore;
use crate::errors::AgentError;
use crate::io::transport::{BackoffPolicy, OfflineQueue};
use crate::legal;
use crate::session::{with_access_token, SessionError};
use crate::state::{derive_attendance_mode, AttendanceMode, WorkerSelf};
use agent_ipc::{
    ConsentRecord, Correction, DataSource, DayState, DaySummary, LegalStatus, LocalMarkStatus,
    MarkLocation, MarkRecord, MarkType, MyScheduleView, Pagination, SecretPin, ServerMark,
    TodayResponse, TodayView,
};
use chrono::{DateTime, Datelike, Duration, NaiveDate, NaiveDateTime, Utc};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex as StdMutex, MutexGuard, RwLock as StdRwLock};
use telemetry_crypto_core::jurisdiction::active_labour_rules;
use telemetry_crypto_core::{
    validate_pin, verify_mark_hash, CanonicalMark, PinPolicyError, PinVerifier,
};
use tokio::sync::{mpsc, watch, Mutex, Notify};

/// After a verified reset code, `SET_PIN` works without the current PIN for this long.
pub const PIN_RESET_WINDOW_SECS: u64 = 600;
/// `/attendance/me/today` refresh period (spec §10).
pub const TODAY_REFRESH_SECS: i64 = 300;
/// Location reading budget per mark (ATT-08).
pub const LOCATION_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(5);
/// Longest idle wait of the background loop.
const LOOP_TICK: std::time::Duration = std::time::Duration::from_secs(15);
const MARKS_PER_PAGE: u32 = 50;
const MAX_DAYS_RANGE: i64 = 62;
/// Years of history the worker can consult (R38 art. 22.1, PORT-03).
const HISTORY_YEARS: i32 = active_labour_rules().history_retention_years as i32;

/// Everything the service needs from the outside, injectable in tests.
pub struct AttendanceDeps {
    pub creds: Arc<dyn CredentialStore>,
    pub journal: MarkJournal,
    /// `offline.db` path (telemetry queue in the same file); `None` = in-memory (tests).
    pub db_path: Option<PathBuf>,
    pub clock: Arc<dyn Clock>,
    pub notifier: Arc<dyn Notifier>,
    pub location: Arc<dyn LocationProvider>,
}

struct TodayCache {
    response: TodayResponse,
    offset_secs: Option<i64>,
}

struct DrainState {
    backoff: BackoffPolicy,
    next_retry_at: Option<DateTime<Utc>>,
}

/// Result of one pass over the mark queue.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct DrainReport {
    pub sent: usize,
    /// Sent marks that had been stored offline (they trigger the notice).
    pub offline_sent: usize,
    pub rejected: usize,
    /// The pass stopped on a network/server error; the rest stays queued.
    pub interrupted: bool,
}

enum SendOutcome {
    Accepted(Box<MarkResponse>),
    /// `400 VALIDATION_ERROR` (reason) — the only answer that drops a mark (ATT-04).
    Rejected(String),
    Failed(SessionError),
}

/// Attendance part of the IPC snapshot (RF-AGENT-12-12).
#[derive(Clone, Debug, PartialEq)]
pub struct AttendanceSnapshot {
    pub mode: AttendanceMode,
    pub today: Option<TodayView>,
    pub pending_marks: usize,
    pub pending_offline_marks: usize,
    pub pending_corrections: u32,
    pub legal: LegalStatus,
    pub work_mode: Option<String>,
    pub location_at_mark: bool,
    /// The service can read a position when marking (RF-AGENT-15-1).
    pub location_available: bool,
}

pub struct AttendanceService {
    api: ApiClient,
    creds: Arc<dyn CredentialStore>,
    journal: StdMutex<MarkJournal>,
    db_path: Option<PathBuf>,
    clock: Arc<dyn Clock>,
    notifier: Arc<dyn Notifier>,
    location: Arc<dyn LocationProvider>,
    engine_state: watch::Receiver<EngineSnapshot>,
    engine_commands: Option<mpsc::UnboundedSender<EngineCommand>>,
    pin_attempts: StdMutex<PinAttempts>,
    reset_window_until: StdMutex<Option<DateTime<Utc>>>,
    today: StdRwLock<Option<TodayCache>>,
    online: AtomicBool,
    send_lock: Mutex<()>,
    drain: StdMutex<DrainState>,
    changes: watch::Sender<u64>,
    wake: Notify,
}

fn lock<T>(m: &StdMutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

/// True for errors that mean "no connection / server unavailable" (keep queued, retry later).
pub fn is_transient(err: &SessionError) -> bool {
    match err {
        SessionError::Api(AgentError::Network(_))
        | SessionError::Api(AgentError::Reqwest(_))
        | SessionError::Api(AgentError::Io(_)) => true,
        SessionError::Api(AgentError::ServerError(status))
        | SessionError::Api(AgentError::Api { status, .. }) => *status >= 500 || *status == 429,
        _ => false,
    }
}

/// Recomputes the hash of a mark returned by the server (ATT-03, `security-model.md` §9.3).
/// A mark without `worker_run`/`employer_rut` cannot be verified and counts as a mismatch.
pub fn verify_server_mark(mark: &ServerMark) -> bool {
    let (Some(worker_run), Some(employer_rut)) = (&mark.worker_run, &mark.employer_rut) else {
        return false;
    };
    let workplace_id = mark
        .workplace_id
        .clone()
        .or_else(|| mark.workplace.as_ref().map(|w| w.id.clone()));
    let canonical = CanonicalMark {
        v: 1,
        mark_id: mark.id.clone(),
        worker_id: mark.worker_id.clone(),
        worker_run: worker_run.clone(),
        employer_rut: employer_rut.clone(),
        r#type: mark.r#type,
        server_ts: mark.server_ts.clone(),
        device_ts: mark.device_ts.clone(),
        offline: mark.offline,
        source: mark.source,
        workplace_id,
        location: mark.location.clone(),
        prev_hash: mark.prev_hash.clone(),
    };
    verify_mark_hash(&canonical, &mark.hash)
}

fn policy_error(e: PinPolicyError) -> OpError {
    let (code, message) = match e {
        PinPolicyError::NonDigits => ("PIN_POLICY_NON_DIGITS", "El PIN solo puede tener números."),
        PinPolicyError::TooShort => (
            "PIN_POLICY_TOO_SHORT",
            "El PIN debe tener entre 6 y 8 dígitos.",
        ),
        PinPolicyError::TooLong => (
            "PIN_POLICY_TOO_LONG",
            "El PIN debe tener entre 6 y 8 dígitos.",
        ),
        PinPolicyError::AllDigitsEqual => (
            "PIN_POLICY_ALL_DIGITS_EQUAL",
            "No uses el mismo número repetido, como 111111.",
        ),
        PinPolicyError::SequentialDigits => (
            "PIN_POLICY_SEQUENTIAL_DIGITS",
            "No uses números repetidos ni seguidos como 123456.",
        ),
        PinPolicyError::MatchesWorkerRun => (
            "PIN_POLICY_MATCHES_WORKER_RUN",
            "No uses los números de tu RUN.",
        ),
    };
    OpError::new(code, message)
}

fn store_error(e: impl std::fmt::Display) -> OpError {
    tracing::error!("attendance local storage error: {e}");
    OpError::new(
        "STORAGE_ERROR",
        "No se pudo guardar la información en este equipo.",
    )
}

fn parse_date(raw: &str) -> Result<NaiveDate, OpError> {
    NaiveDate::parse_from_str(raw.trim(), "%Y-%m-%d")
        .map_err(|_| OpError::new("INVALID_INPUT", "Usa fechas con formato AAAA-MM-DD."))
}

impl AttendanceService {
    pub fn new(
        api_base_url: &str,
        deps: AttendanceDeps,
        engine_state: watch::Receiver<EngineSnapshot>,
        engine_commands: Option<mpsc::UnboundedSender<EngineCommand>>,
    ) -> Result<Arc<Self>, AgentError> {
        let (changes, _) = watch::channel(0u64);
        Ok(Arc::new(Self {
            api: ApiClient::new(api_base_url.to_string())?,
            creds: deps.creds,
            journal: StdMutex::new(deps.journal),
            db_path: deps.db_path,
            clock: deps.clock,
            notifier: deps.notifier,
            location: deps.location,
            engine_state,
            engine_commands,
            pin_attempts: StdMutex::new(PinAttempts::default()),
            reset_window_until: StdMutex::new(None),
            today: StdRwLock::new(None),
            online: AtomicBool::new(true),
            send_lock: Mutex::new(()),
            drain: StdMutex::new(DrainState {
                backoff: BackoffPolicy::default(),
                next_retry_at: None,
            }),
            changes,
            wake: Notify::new(),
        }))
    }

    // ---- shared helpers ---------------------------------------------------------------------

    /// Notified on every change that affects the snapshot.
    pub fn subscribe(&self) -> watch::Receiver<u64> {
        self.changes.subscribe()
    }

    fn changed(&self) {
        self.changes.send_modify(|v| *v = v.wrapping_add(1));
    }

    fn worker_self(&self) -> Option<WorkerSelf> {
        self.engine_state.borrow().worker_self.clone()
    }

    fn linked(&self) -> bool {
        self.creds.get_access_token().is_some()
    }

    fn sync_engine(&self) {
        if let Some(tx) = &self.engine_commands {
            let _ = tx.send(EngineCommand::SyncNow);
        }
    }

    fn worker_tz(&self) -> Option<chrono_tz::Tz> {
        let cached = self
            .today
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .as_ref()
            .and_then(|c| c.response.timezone.clone());
        cached
            .or_else(|| self.worker_self().and_then(|m| m.timezone))
            .and_then(|tz| tz.parse::<chrono_tz::Tz>().ok())
    }

    /// Wall time in the worker's timezone (device timezone when unknown).
    fn local_naive(&self, ts: DateTime<Utc>) -> NaiveDateTime {
        match self.worker_tz() {
            Some(tz) => ts.with_timezone(&tz).naive_local(),
            None => ts.with_timezone(&chrono::Local).naive_local(),
        }
    }

    fn local_date_of(&self, raw_ts: &str) -> Option<NaiveDate> {
        parse_ts(raw_ts).map(|ts| self.local_naive(ts).date())
    }

    /// Maps a failed call to an IPC error; side effects: offline flag, engine resync.
    fn session_error(&self, err: SessionError) -> OpError {
        if is_transient(&err) {
            self.online.store(false, Ordering::SeqCst);
            return OpError::new(
                "OFFLINE",
                "Sin conexión con el servidor. Inténtalo de nuevo más tarde.",
            );
        }
        match err {
            SessionError::NotEnrolled => {
                OpError::new("NOT_ENROLLED", "Este equipo no está vinculado.")
            }
            SessionError::Revoked => {
                self.sync_engine();
                OpError::new("REVOKED", "Tu empleador desvinculó este equipo.")
            }
            SessionError::Api(AgentError::Api {
                code,
                reason,
                retry_after_seconds,
                ..
            }) => {
                let code = reason.unwrap_or(code);
                OpError::new(&code, "El servidor rechazó la solicitud.")
                    .with_retry(retry_after_seconds)
            }
            other => {
                tracing::warn!("attendance call failed: {other}");
                OpError::new("API_ERROR", "No se pudo completar la solicitud.")
            }
        }
    }

    // ---- modes and snapshot -----------------------------------------------------------------

    /// Current [`AttendanceMode`] (no telemetry input, ATT-07).
    pub fn mode(&self) -> AttendanceMode {
        let me = self.worker_self();
        derive_attendance_mode(
            self.linked(),
            me.as_ref(),
            self.creds.get_terms_accepted_version().as_deref(),
            self.creds.get_pin_verifier().is_some(),
        )
    }

    /// `(pending, pending stored offline)` of the journal.
    pub fn pending_counts(&self) -> (usize, usize) {
        lock(&self.journal).pending_counts().unwrap_or((0, 0))
    }

    /// `server_time - device clock` from the last `/attendance/me/today` (ATT-10).
    pub fn server_time_offset(&self) -> Option<i64> {
        self.today
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .as_ref()
            .and_then(|c| c.offset_secs)
    }
}

#[cfg(test)]
impl AttendanceService {
    /// Service over an in-memory journal, system clock, silent notifier and no location.
    pub(crate) fn for_tests(
        api_base_url: &str,
        creds: Arc<dyn CredentialStore>,
        engine_state: watch::Receiver<EngineSnapshot>,
    ) -> Arc<Self> {
        let deps = AttendanceDeps {
            creds,
            journal: MarkJournal::open_in_memory().expect("in-memory journal"),
            db_path: None,
            clock: Arc::new(super::SystemClock),
            notifier: Arc::new(super::test_support::RecordingNotifier::default()),
            location: Arc::new(super::UnavailableLocationProvider),
        };
        Self::new(api_base_url, deps, engine_state, None).expect("attendance service")
    }
}
