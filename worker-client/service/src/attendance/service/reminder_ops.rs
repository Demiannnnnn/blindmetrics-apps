//! Mark reminders against the agreed schedule (AGENT-15).

use super::*;

impl AttendanceService {
    pub(super) fn agreed_today(&self, date: NaiveDate) -> Option<AgreedTimes> {
        let cached = self
            .today
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .as_ref()
            .filter(|c| c.response.date == date.to_string())
            .map(|c| c.response.schedule_today.clone());
        if let Some(schedule) = cached {
            return schedule.map(|s| {
                AgreedTimes::from_strings(
                    s.start.as_deref(),
                    s.end.as_deref(),
                    s.break_start.as_deref(),
                    s.break_end.as_deref(),
                )
            });
        }
        let weekday = date.weekday().number_from_monday();
        let me = self.worker_self()?;
        let day = me
            .schedule
            .as_ref()?
            .days
            .iter()
            .find(|d| u32::from(d.weekday) == weekday)?
            .clone();
        Some(AgreedTimes::from_strings(
            Some(&day.start),
            Some(&day.end),
            day.break_start.as_deref(),
            day.break_end.as_deref(),
        ))
    }

    pub(super) fn mark_types_on(&self, date: NaiveDate) -> Vec<MarkType> {
        let mut types: Vec<MarkType> = self
            .today
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .as_ref()
            .filter(|c| c.response.date == date.to_string())
            .map(|c| c.response.marks.iter().map(|m| m.r#type).collect())
            .unwrap_or_default();
        let worker_id = self.creds.get_worker_id();
        let rows = lock(&self.journal)
            .all(worker_id.as_deref())
            .unwrap_or_default();
        types.extend(
            rows.into_iter()
                .filter(|m| m.record.status != LocalMarkStatus::Rejected)
                .filter(|m| self.local_date_of(&m.record.device_ts) == Some(date))
                .map(|m| m.record.r#type),
        );
        types
    }

    pub(super) fn notice_shown(&self, date: NaiveDate, mark_type: MarkType) -> bool {
        lock(&self.journal)
            .notice_seen(&format!("missing:{date}:{mark_type:?}"))
            .unwrap_or(false)
    }

    /// Missing-mark and disconnection notices, each once per day (persisted keys).
    pub async fn check_reminders(&self, now: DateTime<Utc>) {
        if !matches!(self.mode(), AttendanceMode::Ready { .. }) {
            return;
        }
        let local = self.local_naive(now);
        let (date, time) = (local.date(), local.time());

        if let Some(agreed) = self.agreed_today(date) {
            let mut due = reminders::due_missing_marks(&agreed, &self.mark_types_on(date), time);
            if due.iter().any(|(t, _)| !self.notice_shown(date, *t)) {
                // Spec §10: refresh today at the agreed time + 30 min, so a mark made from
                // another channel (portal) is seen before reminding.
                let _ = self.refresh_today().await;
                due = reminders::due_missing_marks(&agreed, &self.mark_types_on(date), time);
            }
            for (mark_type, at) in due {
                let key = format!("missing:{date}:{mark_type:?}");
                if lock(&self.journal).notice_once(&key, now).unwrap_or(false) {
                    self.notifier.notify(&AttendanceNotice::MissingMark {
                        r#type: mark_type,
                        agreed: reminders::hhmm(at),
                    });
                }
            }
        }

        let Some(me) = self.worker_self() else {
            return;
        };
        if !me.is_remote_or_hybrid() {
            return;
        }
        let Some(start) = me
            .effective_disconnection()
            .and_then(|d| reminders::parse_time(&d.start))
        else {
            return;
        };
        if reminders::disconnection_notice_due(start, time) {
            let key = format!("disconnection:{date}");
            if lock(&self.journal).notice_once(&key, now).unwrap_or(false) {
                self.notifier.notify(&AttendanceNotice::DisconnectionSoon {
                    start: reminders::hhmm(start),
                });
            }
        }
    }

    // ---- unlink / storage -------------------------------------------------------------------
}
