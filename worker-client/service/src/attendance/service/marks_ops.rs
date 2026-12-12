//! Marks: taking a mark with PIN and location, sending it and draining the offline queue (ATT-08).

use super::*;

impl AttendanceService {
    /// `MARK { type, pin }`: the **only** way a mark is created (ATT-01). It is stored in the
    /// journal before any network call and never refused for subscription, telemetry or a later
    /// terms version (ATT-02).
    pub async fn mark(
        self: &Arc<Self>,
        r#type: MarkType,
        pin: &SecretPin,
    ) -> Result<MarkRecord, OpError> {
        match self.mode() {
            AttendanceMode::Unlinked => {
                return Err(OpError::new("NOT_ENROLLED", "Este equipo no está vinculado."))
            }
            AttendanceMode::Exempt => {
                return Err(OpError::new(
                    "ATTENDANCE_EXEMPT",
                    "Tu contrato no está sujeto a control de jornada (art. 22 del Código del Trabajo). No necesitas marcar.",
                ))
            }
            AttendanceMode::NeedsTerms => {
                return Err(OpError::new(
                    "TERMS_REQUIRED",
                    "Acepta los términos y la política de privacidad antes de tu primera marca.",
                ))
            }
            AttendanceMode::NeedsPin => {
                return Err(OpError::new(
                    "PIN_NOT_SET",
                    "Crea tu PIN de asistencia antes de marcar.",
                ))
            }
            AttendanceMode::Ready { .. } => {}
        }
        self.check_pin(pin).await?;

        let now = self.clock.now();
        let client_mark_id = uuid::Uuid::now_v7().to_string();
        let device_ts = format_ts(now);
        let worker_id = self.creds.get_worker_id();
        lock(&self.journal)
            .insert_pending(
                &client_mark_id,
                worker_id.as_deref(),
                r#type,
                &device_ts,
                now,
            )
            .map_err(store_error)?;
        tracing::info!(mark_type = ?r#type, offline = false, "mark queued");
        self.changed();

        // ATT-08: one best-effort reading, only when the schedule asks for it.
        if self
            .worker_self()
            .is_some_and(|m| m.effective_location_at_mark())
        {
            if let Some(location) = self.read_location().await {
                let _ = lock(&self.journal).set_location(&client_mark_id, &location);
            }
        }

        // Sends this mark after any older pending one (device_ts order).
        self.drain_pending().await;

        let service = self.clone();
        tokio::spawn(async move {
            let _ = service.refresh_today().await;
        });

        lock(&self.journal)
            .get(&client_mark_id)
            .map_err(store_error)?
            .map(|m| m.record)
            .ok_or_else(|| store_error("mark vanished from the journal"))
    }

    pub(super) async fn read_location(&self) -> Option<MarkLocation> {
        let provider = self.location.clone();
        match tokio::time::timeout(
            LOCATION_TIMEOUT,
            tokio::task::spawn_blocking(move || provider.read_once()),
        )
        .await
        {
            Ok(Ok(location)) => location,
            _ => {
                tracing::info!("location at mark unavailable; mark sent without it (ATT-08)");
                None
            }
        }
    }

    pub(super) async fn send_one(&self, row: &StoredMark) -> SendOutcome {
        let body = MarkRequest {
            client_mark_id: row.record.client_mark_id.clone(),
            r#type: row.record.r#type,
            device_ts: row.record.device_ts.clone(),
            offline: row.record.offline,
            identification: "DEVICE_PIN",
            location: row.location.clone(),
        };
        let api = self.api.clone();
        let res = with_access_token(&api, self.creds.as_ref(), |token| {
            let api = api.clone();
            let body = body.clone();
            async move { api.post_mark(&token, &body).await }
        })
        .await;
        match res {
            Ok(resp) => SendOutcome::Accepted(Box::new(resp)),
            Err(SessionError::Api(AgentError::Api {
                status: 400,
                code,
                reason,
                ..
            })) => SendOutcome::Rejected(reason.unwrap_or(code)),
            Err(e) => SendOutcome::Failed(e),
        }
    }

    pub(super) fn store_accepted(&self, row: &StoredMark, resp: &MarkResponse) {
        let verified = verify_server_mark(&resp.mark);
        let status = if verified {
            LocalMarkStatus::Confirmed
        } else {
            tracing::warn!(mark_type = ?row.record.r#type, "mark receipt hash does not verify");
            LocalMarkStatus::HashMismatch
        };
        let payload = serde_json::to_string(resp).unwrap_or_default();
        if let Err(e) = lock(&self.journal).record_server_answer(
            &row.record.client_mark_id,
            status,
            &resp.mark,
            resp.duplicate_of.as_deref(),
            &payload,
        ) {
            tracing::error!("could not store the server answer of a mark: {e}");
        }
    }

    /// Sends every pending mark of the current worker in `device_ts` order (RF-AGENT-12-8).
    /// Idempotent by `client_mark_id`. Stops at the first network/server error; the remaining
    /// marks stay queued and are flagged `offline` (ATT-04).
    pub async fn drain_pending(&self) -> DrainReport {
        let _guard = self.send_lock.lock().await;
        let mut report = DrainReport::default();
        let Some(worker_id) = self.creds.get_worker_id() else {
            return report;
        };
        if !self.linked() {
            return report;
        }
        let rows = lock(&self.journal)
            .pending_for_worker(&worker_id)
            .unwrap_or_default();
        if rows.is_empty() {
            return report;
        }
        for (index, row) in rows.iter().enumerate() {
            match self.send_one(row).await {
                SendOutcome::Accepted(resp) => {
                    self.store_accepted(row, &resp);
                    self.online.store(true, Ordering::SeqCst);
                    report.sent += 1;
                    if row.record.offline {
                        report.offline_sent += 1;
                    }
                }
                SendOutcome::Rejected(reason) => {
                    tracing::warn!(mark_type = ?row.record.r#type, %reason, "mark rejected by the server");
                    let _ =
                        lock(&self.journal).record_rejection(&row.record.client_mark_id, &reason);
                    report.rejected += 1;
                }
                SendOutcome::Failed(err) => {
                    {
                        let journal = lock(&self.journal);
                        for rest in &rows[index..] {
                            let _ = journal.record_failed_attempt(&rest.record.client_mark_id);
                        }
                    }
                    if is_transient(&err) {
                        self.online.store(false, Ordering::SeqCst);
                    } else if matches!(err, SessionError::Revoked) {
                        self.sync_engine();
                    }
                    tracing::info!(
                        pending = rows.len() - index,
                        "marks kept in the offline queue: {err}"
                    );
                    report.interrupted = true;
                    break;
                }
            }
        }
        {
            let mut drain = lock(&self.drain);
            if report.interrupted {
                let delay = drain.backoff.next_backoff();
                let delay = Duration::from_std(delay).unwrap_or_else(|_| Duration::seconds(300));
                drain.next_retry_at = Some(self.clock.now() + delay);
            } else {
                drain.backoff.reset();
                drain.next_retry_at = None;
            }
        }
        if report.offline_sent > 0 {
            self.notifier.notify(&AttendanceNotice::OfflineMarksSent {
                count: report.offline_sent,
            });
        }
        self.changed();
        report
    }

    pub(super) fn retry_due(&self, now: DateTime<Utc>) -> bool {
        let pending = self
            .creds
            .get_worker_id()
            .map(|w| {
                lock(&self.journal)
                    .pending_for_worker(&w)
                    .map(|r| !r.is_empty())
                    .unwrap_or(false)
            })
            .unwrap_or(false);
        pending && lock(&self.drain).next_retry_at.map_or(true, |t| now >= t)
    }

    pub(super) fn reset_backoff(&self) {
        let mut drain = lock(&self.drain);
        drain.backoff.reset();
        drain.next_retry_at = None;
    }

    // ---- reads (ATT-05, ATT-06, ATT-09) -----------------------------------------------------
}
