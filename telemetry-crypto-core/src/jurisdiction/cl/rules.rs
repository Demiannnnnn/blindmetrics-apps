//! Chilean labour-law parameters (PORT-03): Código del Trabajo, Ley 21.561 and
//! Resolución Exenta N°38/2024 (R38). Changing a Chilean limit means editing only this file.

use crate::jurisdiction::labour_rules::{LabourRules, WeeklyMaxEntry};

/// Weekly maximum of Ley 21.561 (ATT-11): 44 h until 2026-04-25, 42 h from 2026-04-26,
/// 40 h from 2028-04-26.
pub const CL_WEEKLY_MAX_HOURS_SCHEDULE: [WeeklyMaxEntry; 3] = [
    WeeklyMaxEntry {
        from: None,
        max_hours: 44,
    },
    WeeklyMaxEntry {
        from: Some("2026-04-26"),
        max_hours: 42,
    },
    WeeklyMaxEntry {
        from: Some("2028-04-26"),
        max_hours: 40,
    },
];

/// Chilean legal parameters.
pub const CL_RULES: LabourRules = LabourRules {
    default_timezone: "America/Santiago",
    default_locale: "es-CL",
    weekly_max_hours_schedule: &CL_WEEKLY_MAX_HOURS_SCHEDULE,
    // CT art. 28 (ATT-11).
    daily_max_hours: 10,
    // CT art. 152 quáter J.
    min_disconnection_hours: 12,
    // R38 art. 45.1 and 45.4.
    missing_mark_grace_min: 30,
    disconnection_notice_min: 30,
    // R38 art. 40 (ATT-05).
    correction_opposition_hours: 48,
    // R38 art. 22.1 and 25.
    history_retention_years: 5,
    report_max_months: 60,
    // R38 art. 27.3.
    special_days_report_max_months: 24,
    // R38 art. 22.1.
    ex_worker_portal_days: 90,
    // api-contract §9.4 v3.1.
    absence_note_max_chars: 300,
};

// Consistency of the Chilean parameters, checked at compile time.
const _: () = {
    // The report range covers the whole retention period; the special-days report, less.
    assert!(CL_RULES.report_max_months == CL_RULES.history_retention_years * 12);
    assert!(CL_RULES.special_days_report_max_months <= CL_RULES.report_max_months);
    // Disconnection plus a full ordinary day fit in 24 hours.
    assert!(CL_RULES.min_disconnection_hours as u32 + CL_RULES.daily_max_hours as u32 <= 24);
    // Every weekly maximum is larger than one day's maximum and never rises over time.
    let rows = CL_RULES.weekly_max_hours_schedule;
    assert!(!rows.is_empty() && rows[0].from.is_none());
    let mut i = 0;
    while i < rows.len() {
        assert!(rows[i].max_hours > CL_RULES.daily_max_hours);
        if i > 0 {
            assert!(rows[i].from.is_some() && rows[i].max_hours <= rows[i - 1].max_hours);
        }
        i += 1;
    }
};

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveDate;

    fn date(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, "%Y-%m-%d").expect("test date")
    }

    #[test]
    fn weekly_max_follows_ley_21561_schedule() {
        assert_eq!(CL_RULES.weekly_max_hours_on(date("2024-01-01")), 44);
        assert_eq!(CL_RULES.weekly_max_hours_on(date("2026-04-25")), 44);
        assert_eq!(CL_RULES.weekly_max_hours_on(date("2026-04-26")), 42);
        assert_eq!(CL_RULES.weekly_max_hours_on(date("2028-04-25")), 42);
        assert_eq!(CL_RULES.weekly_max_hours_on(date("2028-04-26")), 40);
        assert_eq!(CL_RULES.weekly_max_hours_on(date("2035-01-01")), 40);
    }

    #[test]
    fn weekly_schedule_is_well_formed() {
        let rows = CL_RULES.weekly_max_hours_schedule;
        assert_eq!(rows.first().map(|r| r.from), Some(None));
        let mut previous: Option<NaiveDate> = None;
        for row in rows.iter().skip(1) {
            let from = row.from.expect("only the first row is open-ended");
            let parsed = date(from);
            assert_eq!(parsed.format("%Y-%m-%d").to_string(), from);
            if let Some(prev) = previous {
                assert!(parsed > prev, "rows must be in ascending order");
            }
            previous = Some(parsed);
        }
    }

    #[test]
    fn chilean_limits_and_deadlines() {
        assert_eq!(CL_RULES.default_timezone, "America/Santiago");
        assert_eq!(CL_RULES.default_locale, "es-CL");
        assert_eq!(CL_RULES.daily_max_hours, 10);
        assert_eq!(CL_RULES.min_disconnection_hours, 12);
        assert_eq!(CL_RULES.min_disconnection_minutes(), 720);
        assert_eq!(CL_RULES.missing_mark_grace_min, 30);
        assert_eq!(CL_RULES.disconnection_notice_min, 30);
        assert_eq!(CL_RULES.correction_opposition_hours, 48);
        assert_eq!(CL_RULES.history_retention_years, 5);
        assert_eq!(CL_RULES.ex_worker_portal_days, 90);
        assert_eq!(CL_RULES.absence_note_max_chars, 300);
        assert_eq!(CL_RULES.special_days_report_max_months, 24);
    }
}
