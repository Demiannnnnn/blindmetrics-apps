//! Terms acceptance, unlinking and the service loop.

use super::*;

impl AttendanceService {
    /// `ACCEPT_TERMS`: only the embedded texts can be accepted.
    pub async fn accept_terms(
        &self,
        version: &str,
        hash: &str,
        privacy_version: &str,
        privacy_hash: &str,
    ) -> Result<String, OpError> {
        if !self.linked() {
            return Err(OpError::new(
                "NOT_ENROLLED",
                "Este equipo no está vinculado.",
            ));
        }
        if !legal::matches_embedded(version, hash, privacy_version, privacy_hash) {
            return Err(OpError::new(
                "TERMS_MISMATCH",
                "Los términos aceptados no coinciden con los que muestra esta app.",
            ));
        }
        let terms = legal::worker_terms_id();
        let privacy = legal::privacy_policy_id();
        let api = self.api.clone();
        let res = with_access_token(&api, self.creds.as_ref(), |token| {
            let api = api.clone();
            let terms = terms.clone();
            let privacy = privacy.clone();
            async move {
                let body = TermsAcceptanceRequest {
                    document: legal::WORKER_TERMS_DOCUMENT,
                    version: &terms.version,
                    hash: &terms.hash,
                    privacy_version: &privacy.version,
                    privacy_hash: &privacy.hash,
                };
                api.accept_terms(&token, &body).await
            }
        })
        .await;
        match res {
            Ok(resp) => {
                self.creds
                    .set_terms_accepted_version(Some(&resp.terms_accepted_version))
                    .map_err(store_error)?;
                tracing::info!("worker terms accepted");
                self.sync_engine();
                self.changed();
                Ok(resp.terms_accepted_version)
            }
            Err(SessionError::Api(ref e)) if e.reason() == Some("TERMS_VERSION_MISMATCH") => {
                Err(OpError::new(
                    "TERMS_OUTDATED",
                    "Hay una versión más nueva de esta app. Actualízala para continuar.",
                ))
            }
            Err(e) => Err(self.session_error(e)),
        }
    }

    // ---- PIN (SEC-19, SEC-20) ---------------------------------------------------------------

    /// Before an explicit unlink: last attempt to send pending marks, then the journal is erased
    /// with the credentials (RF-AGENT-12-10).
    pub async fn prepare_unlink(&self) {
        let report = self.drain_pending().await;
        let (left, _) = self.pending_counts();
        if left > 0 {
            tracing::warn!(left, sent = report.sent, "unlink with unsent marks");
        }
        if let Err(e) = lock(&self.journal).clear() {
            tracing::error!("could not clear the mark journal: {e}");
        }
        *self.today.write().unwrap_or_else(|p| p.into_inner()) = None;
        lock(&self.pin_attempts).record_success();
        *lock(&self.reset_window_until) = None;
        self.changed();
    }

    /// The telemetry queue stored in the same `offline.db` (in memory for tests).
    pub fn open_telemetry_queue(&self) -> Option<OfflineQueue> {
        match &self.db_path {
            Some(path) => OfflineQueue::open(path).ok(),
            None => OfflineQueue::open_in_memory().ok(),
        }
    }

    // ---- background task (architecture.md §4.1 "attendance task") ---------------------------

    /// Mark queue drain with backoff and on reconnect, today refresh every 5 min, pending PIN
    /// events, local notices and journal retention. Never creates a mark (ATT-01).
    pub async fn run(self: Arc<Self>, shutdown: Arc<Notify>) {
        let mut engine_rx = self.engine_state.clone();
        let mut engine_alive = true;
        let mut had_error = engine_rx.borrow().last_error.is_some();
        let mut last_today: Option<DateTime<Utc>> = None;
        let mut last_retention: Option<DateTime<Utc>> = None;
        loop {
            let now = self.clock.now();
            if self.linked()
                && last_today.map_or(true, |t| (now - t).num_seconds() >= TODAY_REFRESH_SECS)
            {
                let _ = self.refresh_today().await;
                // Undelivered PIN events are retried at the same pace (not every tick).
                self.retry_pin_events().await;
                last_today = Some(now);
            }
            if self.retry_due(now) {
                self.drain_pending().await;
            }
            self.check_reminders(now).await;
            if last_retention.map_or(true, |t| (now - t).num_hours() >= 24) {
                let _ = lock(&self.journal).enforce_retention(now);
                last_retention = Some(now);
            }

            let until_retry = lock(&self.drain)
                .next_retry_at
                .and_then(|t| (t - self.clock.now()).to_std().ok())
                .unwrap_or(LOOP_TICK);
            let wait = until_retry.clamp(std::time::Duration::from_secs(1), LOOP_TICK);
            tokio::select! {
                _ = shutdown.notified() => break,
                _ = self.wake.notified() => self.reset_backoff(),
                changed = engine_rx.changed(), if engine_alive => {
                    if changed.is_err() {
                        engine_alive = false;
                        continue;
                    }
                    let (error_now, synced) = {
                        let snap = engine_rx.borrow();
                        (snap.last_error.is_some(), snap.worker_self.is_some())
                    };
                    if had_error && !error_now && synced {
                        // The lifecycle poll reached the server again: reconnect.
                        self.reset_backoff();
                    }
                    had_error = error_now;
                    self.changed();
                }
                _ = tokio::time::sleep(wait) => {}
            }
        }
    }
}
