//! Read side of the attendance service: snapshot, today, marks, days, schedule, consent history and corrections.

use super::*;

impl AttendanceService {
    pub fn snapshot(&self) -> AttendanceSnapshot {
        let me = self.worker_self();
        let mode = self.mode();
        let (pending_marks, pending_offline_marks) = self.pending_counts();
        let pending_corrections = self
            .today
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .as_ref()
            .map(|c| c.response.pending_corrections)
            .unwrap_or(0);
        let legal = LegalStatus {
            accepted_version: me
                .as_ref()
                .and_then(|m| m.terms_accepted_version.clone())
                .or_else(|| self.creds.get_terms_accepted_version()),
            required_version: me.as_ref().and_then(|m| m.terms_required_version.clone()),
            embedded_terms_version: Some(legal::worker_terms_id().version),
            embedded_privacy_version: Some(legal::privacy_policy_id().version),
        };
        AttendanceSnapshot {
            mode,
            today: (mode != AttendanceMode::Unlinked).then(|| self.today_view()),
            pending_marks,
            pending_offline_marks,
            pending_corrections,
            legal,
            work_mode: me
                .as_ref()
                .and_then(|m| m.work_mode)
                .map(|w| w.as_str().to_string()),
            location_at_mark: me.as_ref().is_some_and(|m| m.effective_location_at_mark()),
            location_available: self.location.available(),
        }
    }

    /// First tooltip line of the tray (spec §7).
    pub fn tray_line(&self) -> String {
        let (pending, _) = self.pending_counts();
        match self.mode() {
            AttendanceMode::Unlinked => return "Equipo sin vincular".to_string(),
            AttendanceMode::Exempt => return "Asistencia: no aplica (art. 22)".to_string(),
            AttendanceMode::NeedsTerms | AttendanceMode::NeedsPin => {
                return "Asistencia: completa la configuración".to_string()
            }
            AttendanceMode::Ready { .. } => {}
        }
        if pending == 1 {
            return "1 marca pendiente de envío".to_string();
        }
        if pending > 1 {
            return format!("{pending} marcas pendientes de envío");
        }
        let cached = self
            .today
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .as_ref()
            .map(|c| c.response.clone());
        let Some(today) = cached else {
            return "Asistencia".to_string();
        };
        let since = |t: MarkType| {
            today
                .marks
                .iter()
                .rev()
                .find(|m| m.r#type == t)
                .and_then(|m| parse_ts(m.effective_ts.as_deref().unwrap_or(&m.server_ts)))
        };
        let hhmm = |ts: DateTime<Utc>| self.local_naive(ts).format("%H:%M").to_string();
        match today.state {
            DayState::Working => match since(MarkType::WorkdayStart) {
                Some(ts) => format!("En jornada desde {}", hhmm(ts)),
                None => "En jornada".to_string(),
            },
            DayState::OnBreak => match since(MarkType::BreakStart) {
                Some(ts) => format!("En colación desde {}", hhmm(ts)),
                None => "En colación".to_string(),
            },
            DayState::Off | DayState::Unknown => "Fuera de jornada".to_string(),
        }
    }

    // ---- terms (LEG-04, LEG-05) -------------------------------------------------------------

    /// Refreshes the `/attendance/me/today` cache; detects new corrections (notice).
    pub async fn refresh_today(&self) -> Result<(), OpError> {
        if !self.linked() {
            return Err(OpError::new(
                "NOT_ENROLLED",
                "Este equipo no está vinculado.",
            ));
        }
        let api = self.api.clone();
        let res = with_access_token(&api, self.creds.as_ref(), |token| {
            let api = api.clone();
            async move { api.get_today(&token).await }
        })
        .await;
        match res {
            Ok(response) => {
                let offset_secs = parse_ts(&response.server_time)
                    .map(|server| (server - self.clock.now()).num_seconds());
                let pending_corrections = response.pending_corrections;
                *self.today.write().unwrap_or_else(|p| p.into_inner()) = Some(TodayCache {
                    response,
                    offset_secs,
                });
                let was_offline = !self.online.swap(true, Ordering::SeqCst);
                if was_offline {
                    // Reconnected: drain the queue now (spec §10).
                    self.wake.notify_one();
                }
                if pending_corrections > 0 {
                    self.notice_new_corrections().await;
                }
                self.changed();
                Ok(())
            }
            Err(e) => {
                let err = self.session_error(e);
                self.changed();
                Err(err)
            }
        }
    }

    pub(super) async fn notice_new_corrections(&self) {
        let api = self.api.clone();
        let res = with_access_token(&api, self.creds.as_ref(), |token| {
            let api = api.clone();
            async move { api.get_my_corrections(&token, Some("PENDING")).await }
        })
        .await;
        let Ok(corrections) = res else {
            return;
        };
        let now = self.clock.now();
        let mut fresh = false;
        {
            let journal = lock(&self.journal);
            for c in corrections
                .iter()
                .filter(|c| c.status == agent_ipc::CorrectionStatus::Pending)
            {
                if journal
                    .notice_once(&format!("correction:{}", c.id), now)
                    .unwrap_or(false)
                {
                    fresh = true;
                }
            }
        }
        if fresh {
            self.notifier.notify(&AttendanceNotice::CorrectionProposed);
        }
    }

    /// `TODAY` view: server data while online, local journal otherwise (`source`).
    pub fn today_view(&self) -> TodayView {
        let now = self.clock.now();
        let today = self.local_naive(now).date();
        let worker_id = self.creds.get_worker_id();
        let rows = lock(&self.journal)
            .all(worker_id.as_deref())
            .unwrap_or_default();
        let local_marks = rows
            .into_iter()
            .filter(|m| self.local_date_of(&m.record.device_ts) == Some(today))
            .map(|m| m.record)
            .collect();
        let cache = self.today.read().unwrap_or_else(|p| p.into_inner());
        let online = self.online.load(Ordering::SeqCst);
        TodayView {
            source: if online && cache.is_some() {
                DataSource::Server
            } else {
                DataSource::Local
            },
            server: cache.as_ref().map(|c| c.response.clone()),
            local_marks,
            server_time_offset_secs: cache.as_ref().and_then(|c| c.offset_secs),
        }
    }

    pub(super) fn validate_range(
        &self,
        from: &str,
        to: &str,
    ) -> Result<(NaiveDate, NaiveDate), OpError> {
        let from = parse_date(from)?;
        let to = parse_date(to)?;
        if from > to {
            return Err(OpError::new(
                "INVALID_INPUT",
                "La fecha inicial debe ser anterior a la final.",
            ));
        }
        let today = self.local_naive(self.clock.now()).date();
        let oldest = today
            .with_year(today.year() - HISTORY_YEARS)
            .unwrap_or(today - Duration::days(365 * HISTORY_YEARS as i64));
        if from < oldest {
            return Err(OpError::new(
                "INVALID_INPUT",
                format!("Puedes consultar hasta {HISTORY_YEARS} años hacia atrás."),
            ));
        }
        Ok((from, to))
    }

    pub(super) fn journal_in_range(
        &self,
        from: NaiveDate,
        to: NaiveDate,
        only_unsent: bool,
    ) -> Vec<MarkRecord> {
        let worker_id = self.creds.get_worker_id();
        let rows = lock(&self.journal)
            .all(worker_id.as_deref())
            .unwrap_or_default();
        let mut out: Vec<MarkRecord> = rows
            .into_iter()
            .filter(|m| {
                self.local_date_of(&m.record.device_ts)
                    .is_some_and(|d| d >= from && d <= to)
            })
            .filter(|m| {
                !only_unsent
                    || matches!(
                        m.record.status,
                        LocalMarkStatus::Pending | LocalMarkStatus::Rejected
                    )
            })
            .map(|m| m.record)
            .collect();
        out.reverse(); // newest first, like the server
        out
    }

    /// `MARKS { from, to, page }`: server when reachable, local journal otherwise.
    pub async fn marks(
        &self,
        from: &str,
        to: &str,
        page: Option<u32>,
    ) -> Result<
        (
            DataSource,
            Vec<ServerMark>,
            Vec<MarkRecord>,
            Option<Pagination>,
        ),
        OpError,
    > {
        let (from_d, to_d) = self.validate_range(from, to)?;
        let (from_s, to_s) = (from_d.to_string(), to_d.to_string());
        let page = page.unwrap_or(1).max(1);
        let api = self.api.clone();
        let res = with_access_token(&api, self.creds.as_ref(), |token| {
            let api = api.clone();
            let (from_s, to_s) = (from_s.clone(), to_s.clone());
            async move {
                api.get_my_marks(&token, &from_s, &to_s, page, MARKS_PER_PAGE)
                    .await
            }
        })
        .await;
        match res {
            Ok(collection) => {
                self.online.store(true, Ordering::SeqCst);
                Ok((
                    DataSource::Server,
                    collection.data,
                    self.journal_in_range(from_d, to_d, true),
                    collection.pagination,
                ))
            }
            Err(e)
                if is_transient(&e)
                    || matches!(e, SessionError::NotEnrolled | SessionError::Revoked) =>
            {
                if is_transient(&e) {
                    self.online.store(false, Ordering::SeqCst);
                }
                Ok((
                    DataSource::Local,
                    Vec::new(),
                    self.journal_in_range(from_d, to_d, false),
                    None,
                ))
            }
            Err(e) => Err(self.session_error(e)),
        }
    }

    /// `DAYS { from, to }`: server summaries only (ATT-09), at most 62 days.
    pub async fn days(&self, from: &str, to: &str) -> Result<Vec<DaySummary>, OpError> {
        let (from_d, to_d) = self.validate_range(from, to)?;
        if (to_d - from_d).num_days() >= MAX_DAYS_RANGE {
            return Err(OpError::new(
                "INVALID_INPUT",
                "Consulta como máximo 62 días a la vez.",
            ));
        }
        let (from_s, to_s) = (from_d.to_string(), to_d.to_string());
        let api = self.api.clone();
        with_access_token(&api, self.creds.as_ref(), |token| {
            let api = api.clone();
            let (from_s, to_s) = (from_s.clone(), to_s.clone());
            async move { api.get_my_days(&token, &from_s, &to_s).await }
        })
        .await
        .map_err(|e| self.session_error(e))
    }

    /// `CONSENT_HISTORY` (RF-AGENT-17-1): the worker's id comes from the last `GET /workers/me`.
    pub async fn consent_history(&self) -> Result<Vec<ConsentRecord>, OpError> {
        if !self.linked() {
            return Err(OpError::new(
                "NOT_ENROLLED",
                "Este equipo no está vinculado.",
            ));
        }
        let Some(worker_id) = self.worker_self().map(|w| w.id) else {
            return Err(OpError::new(
                "OFFLINE",
                "Tu historial se consulta con conexión.",
            ));
        };
        let api = self.api.clone();
        with_access_token(&api, self.creds.as_ref(), |token| {
            let api = api.clone();
            let id = worker_id.clone();
            async move { api.get_my_consent_records(&token, &id).await }
        })
        .await
        .map_err(|e| self.session_error(e))
    }

    /// `SCHEDULE` (RF-AGENT-16-1): read-only, never cached; `OFFLINE` without connection.
    pub async fn schedule(&self) -> Result<MyScheduleView, OpError> {
        let api = self.api.clone();
        with_access_token(&api, self.creds.as_ref(), |token| {
            let api = api.clone();
            async move { api.get_my_schedule(&token).await }
        })
        .await
        .map_err(|e| self.session_error(e))
    }

    /// `CORRECTIONS`.
    pub async fn corrections(&self) -> Result<Vec<Correction>, OpError> {
        let api = self.api.clone();
        with_access_token(&api, self.creds.as_ref(), |token| {
            let api = api.clone();
            async move { api.get_my_corrections(&token, None).await }
        })
        .await
        .map_err(|e| self.session_error(e))
    }

    /// `RESPOND_CORRECTION { id, accept }` (ATT-05).
    pub async fn respond_correction(&self, id: &str, accept: bool) -> Result<Correction, OpError> {
        if uuid::Uuid::parse_str(id).is_err() {
            return Err(OpError::new(
                "INVALID_INPUT",
                "Identificador de corrección inválido.",
            ));
        }
        let api = self.api.clone();
        let owned = id.to_string();
        let res = with_access_token(&api, self.creds.as_ref(), |token| {
            let api = api.clone();
            let id = owned.clone();
            async move { api.respond_correction(&token, &id, accept).await }
        })
        .await;
        match res {
            Ok(correction) => {
                tracing::info!(accept, "correction answered");
                let _ = self.refresh_today().await;
                Ok(correction)
            }
            Err(SessionError::Api(ref e)) if e.reason() == Some("CORRECTION_NOT_PENDING") => {
                Err(OpError::new(
                    "CORRECTION_NOT_PENDING",
                    "Esta corrección ya no está pendiente.",
                ))
            }
            Err(e) => Err(self.session_error(e)),
        }
    }

    // ---- notices (RF-AGENT-12-13) -----------------------------------------------------------
}
