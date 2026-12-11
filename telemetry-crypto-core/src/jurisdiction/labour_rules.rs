//! Country-neutral labour-law parameters (PORT-03).
//!
//! Every legal limit, deadline and time-varying cap that the apps apply or show lives in one
//! [`LabourRules`] value per jurisdiction (e.g. [`super::cl::rules::CL_RULES`]). Core code reads
//! them through [`super::Jurisdiction::labour_rules`] instead of writing the numbers by hand.

use chrono::NaiveDate;

/// One row of a weekly-maximum table with validity dates (PORT-03).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WeeklyMaxEntry {
    /// First day (`YYYY-MM-DD`, inclusive) this cap applies; `None` = since always.
    pub from: Option<&'static str>,
    /// Ordinary weekly maximum in hours.
    pub max_hours: u8,
}

/// Legal parameters of one jurisdiction (PORT-03).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LabourRules {
    /// Default IANA time zone of workers and employers.
    pub default_timezone: &'static str,
    /// Default BCP 47 locale for dates, numbers and collation.
    pub default_locale: &'static str,
    /// Weekly maximum with validity dates, ordered by `from` ascending; the first row has
    /// `from: None`.
    pub weekly_max_hours_schedule: &'static [WeeklyMaxEntry],
    /// Daily ordinary maximum in hours.
    pub daily_max_hours: u8,
    /// Minimum continuous disconnection for remote/hybrid workers, in hours.
    pub min_disconnection_hours: u8,
    /// Minutes after an agreed time before a missing mark is reported.
    pub missing_mark_grace_min: u32,
    /// Minutes before the disconnection window when the worker is notified.
    pub disconnection_notice_min: u32,
    /// Hours the worker has to answer a proposed correction.
    pub correction_opposition_hours: u32,
    /// Years attendance records are kept and can be consulted.
    pub history_retention_years: u32,
    /// Longest range of a report, in months.
    pub report_max_months: u32,
    /// Longest range of the Sundays/holidays report, in months.
    pub special_days_report_max_months: u32,
    /// Days an ex-worker keeps access to the records portal.
    pub ex_worker_portal_days: u32,
    /// Longest absence note, in characters.
    pub absence_note_max_chars: usize,
}

impl LabourRules {
    /// Weekly maximum in force on `date` (the last row whose `from` is on or before it).
    #[must_use]
    pub fn weekly_max_hours_on(&self, date: NaiveDate) -> u8 {
        let day = date.format("%Y-%m-%d").to_string();
        self.weekly_max_hours_schedule
            .iter()
            .rev()
            .find(|entry| match entry.from {
                None => true,
                Some(from) => from <= day.as_str(),
            })
            .map_or(0, |entry| entry.max_hours)
    }

    /// Minimum continuous disconnection in minutes.
    #[must_use]
    pub const fn min_disconnection_minutes(&self) -> u32 {
        self.min_disconnection_hours as u32 * 60
    }
}
