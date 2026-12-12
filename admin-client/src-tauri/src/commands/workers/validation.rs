//! Field and form validation for workers: RUN, email, job title, time zone, hours, role and list queries.

use super::*;

impl CreateWorkerForm {
    /// Validates the whole form and returns the canonical RUN (`12.345.678-5`).
    ///
    /// Enforces ATT-11 (warnings only, never here), ATT-12 (only art. 22 may skip the
    /// schedule), DP-04 (location needs FIELD + cause), DP-05 (no screenshots outside
    /// `ON_SITE`) and DP-08 (an all-false consent is valid: attendance-only worker).
    pub fn validate(&self) -> Result<String, CommandError> {
        let name = self.name.trim();
        if name.chars().count() < 2 || name.chars().count() > 255 {
            return Err(CommandError::validation(
                "El nombre debe tener entre 2 y 255 caracteres.",
            ));
        }

        let canonical_run = validate_run(&self.run)?;
        validate_personal_email(&self.personal_email)?;
        validate_job_title(&self.job_title)?;

        if self.workplace_id.trim().is_empty() {
            return Err(CommandError::validation(
                "Se requiere seleccionar un lugar de trabajo.",
            ));
        }

        let role_upper = validate_role(&self.role_type)?;

        if !self.art22_exempt {
            let sched = self.schedule.as_ref().ok_or_else(|| {
                CommandError::validation(
                    "Se debe ingresar la jornada pactada para trabajadores no exentos del art. 22.",
                )
            })?;
            validate_schedule(sched, self.work_mode)?;
        }

        if let Some(tz) = &self.timezone {
            if !tz.trim().is_empty() {
                validate_timezone(tz)?;
            }
        }

        // DP-05: screenshots not allowed for REMOTE or HYBRID
        if self.consent_flags.productivity_screenshots && self.work_mode != WorkMode::OnSite {
            return Err(CommandError::new(
                "SCREENSHOTS_NOT_ALLOWED_REMOTE",
                "Las capturas de pantalla no están permitidas para trabajadores en teletrabajo o modalidad mixta (R38 art. 55 a).",
            ));
        }

        // DP-04 / RF-ADMIN-14-2: location tracking requires FIELD role and location_cause
        if self.consent_flags.location {
            if role_upper != "FIELD" {
                return Err(CommandError::new(
                    "VALIDATION_ERROR",
                    "La ubicación solo puede solicitarse a trabajadores en terreno (FIELD).",
                ));
            }
            validate_location_cause(self.location_cause.as_deref())?;
        }

        if let Some(ttl) = self.enrollment_ttl_hours {
            if !(1..=72).contains(&ttl) {
                return Err(CommandError::validation(
                    "La vigencia del código debe estar entre 1 y 72 horas.",
                ));
            }
        }

        validate_consent_descriptions(&self.consent_flags, &self.consent_descriptions)?;

        Ok(canonical_run)
    }

    pub fn normalized_descriptions(&self) -> ConsentDescriptions {
        let mut d = self.consent_descriptions.clone();
        d.retain_enabled(&self.consent_flags);
        d
    }
}

/// RFC 3986 unreserved characters stay literal; everything else is escaped.
pub(super) const QUERY_VALUE_ENCODE_SET: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'.')
    .remove(b'_')
    .remove(b'~');

pub const VALID_ROLES: [&str; 2] = ["OFFICE", "FIELD"];

/// Top-level areas of the IANA tz database (plus `Etc`). Used for a lightweight
/// format check; the server remains the authority on the exact zone list.
pub(super) const IANA_AREAS: [&str; 11] = [
    "Africa",
    "America",
    "Antarctica",
    "Arctic",
    "Asia",
    "Atlantic",
    "Australia",
    "Europe",
    "Indian",
    "Pacific",
    "Etc",
];

pub(super) const MIN_SEARCH_LEN: usize = 2;

pub(super) const MAX_PER_PAGE: usize = 100;

pub(super) fn validation_error(message: impl Into<String>) -> CommandError {
    CommandError::validation(message)
}

pub(super) fn parse_work_hour(t: &str) -> Option<chrono::NaiveTime> {
    let t = t.trim();
    chrono::NaiveTime::parse_from_str(t, "%H:%M:%S")
        .or_else(|_| chrono::NaiveTime::parse_from_str(t, "%H:%M"))
        .ok()
}

/// Accepts `HH:MM` or `HH:MM:SS` and returns the `HH:MM:SS` form the API expects.
pub fn normalize_work_hour(t: &str) -> Result<String, CommandError> {
    parse_work_hour(t)
        .map(|time| time.format("%H:%M:%S").to_string())
        .ok_or_else(|| validation_error("Work hours must be in HH:MM format"))
}

pub fn validate_work_hours(start: &str, end: &str) -> Result<(), CommandError> {
    match (parse_work_hour(start), parse_work_hour(end)) {
        (Some(s), Some(e)) if s < e => Ok(()),
        (Some(_), Some(_)) => Err(validation_error(
            "Work hours start must be earlier than end",
        )),
        _ => Err(validation_error("Work hours must be in HH:MM format")),
    }
}

pub fn validate_timezone(tz: &str) -> Result<(), CommandError> {
    let tz = tz.trim();
    if tz == "UTC" {
        return Ok(());
    }
    let mut parts = tz.split('/');
    let area_ok = parts.next().is_some_and(|a| IANA_AREAS.contains(&a));
    let rest: Vec<&str> = parts.collect();
    let rest_ok = !rest.is_empty()
        && rest.iter().all(|seg| {
            !seg.is_empty()
                && seg
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '+'))
        });
    if area_ok && rest_ok {
        Ok(())
    } else {
        Err(validation_error(format!(
            "'{tz}' is not a valid IANA timezone (e.g. {})",
            active_labour_rules().default_timezone
        )))
    }
}

/// Every enabled category needs a 10–500 character description (RF-ADMIN-08-2).
pub fn validate_consent_descriptions(
    flags: &ConsentFlags,
    descriptions: &ConsentDescriptions,
) -> Result<(), CommandError> {
    // Validate descriptions: required for active flags, 10..=500 chars (RF-ADMIN-08-2)
    let check_desc = |flag: bool, desc: Option<&str>, cat_name: &str| -> Result<(), CommandError> {
        if flag {
            // Count characters, not bytes: accented text must match the UI limit.
            let len = desc.unwrap_or("").trim().chars().count();
            if !(10..=500).contains(&len) {
                return Err(CommandError::validation(format!(
                    "Description for '{}' must be between 10 and 500 characters",
                    cat_name
                )));
            }
        }
        Ok(())
    };

    check_desc(
        flags.system_activity,
        descriptions.system_activity.as_deref(),
        "system_activity",
    )?;
    check_desc(
        flags.network_activity,
        descriptions.network_activity.as_deref(),
        "network_activity",
    )?;
    check_desc(
        flags.productivity_basic,
        descriptions.productivity_basic.as_deref(),
        "productivity_basic",
    )?;
    check_desc(
        flags.productivity_screenshots,
        descriptions.productivity_screenshots.as_deref(),
        "productivity_screenshots",
    )?;
    check_desc(
        flags.file_activity,
        descriptions.file_activity.as_deref(),
        "file_activity",
    )?;
    check_desc(flags.location, descriptions.location.as_deref(), "location")?;
    Ok(())
}

/// RUN (RF-ADMIN-14-2, PORT-02): validated through `telemetry_crypto_core::jurisdiction`; returns the canonical form.
pub fn validate_run(raw: &str) -> Result<String, CommandError> {
    if raw.trim().is_empty() {
        return Err(CommandError::validation(
            "Se requiere el RUN del trabajador.",
        ));
    }
    Jurisdiction::active()
        .parse_national_id(raw)
        .map(|id| id.canonical_format())
        .map_err(|e| CommandError::validation(format!("RUN inválido: {e}")))
}

/// Personal email (R38 art. 12 e): receives every mark receipt, so a plausible address is required.
pub fn validate_personal_email(raw: &str) -> Result<(), CommandError> {
    let e = raw.trim();
    let ok = e.chars().count() <= 254
        && !e.chars().any(char::is_whitespace)
        && e.split_once('@').is_some_and(|(local, domain)| {
            !local.is_empty()
                && !domain.contains('@')
                && domain.contains('.')
                && !domain.starts_with('.')
                && !domain.ends_with('.')
        });
    if ok {
        Ok(())
    } else {
        Err(CommandError::validation(
            "Se requiere un correo personal válido.",
        ))
    }
}

/// Job title, 2–100 characters (not bytes).
pub fn validate_job_title(raw: &str) -> Result<(), CommandError> {
    let n = raw.trim().chars().count();
    if (2..=100).contains(&n) {
        Ok(())
    } else {
        Err(CommandError::validation(
            "El cargo debe tener entre 2 y 100 caracteres.",
        ))
    }
}

/// `location_cause`, 20–500 characters, shown verbatim to the worker (DP-04, R38 art. 53 e).
pub fn validate_location_cause(raw: Option<&str>) -> Result<(), CommandError> {
    let len = raw.unwrap_or("").trim().chars().count();
    if (20..=500).contains(&len) {
        Ok(())
    } else {
        Err(CommandError::new(
            "LOCATION_CAUSE_REQUIRED",
            "Se requiere declarar una causa de seguridad o legal (20 a 500 caracteres) para solicitar ubicación (R38 art. 53 e).",
        ))
    }
}

pub(super) fn validate_date(raw: &str, what: &str) -> Result<(), CommandError> {
    chrono::NaiveDate::parse_from_str(raw.trim(), "%Y-%m-%d")
        .map(|_| ())
        .map_err(|_| validation_error(format!("{what} inválida (use AAAA-MM-DD)")))
}

pub(super) fn validate_role(role: &str) -> Result<String, CommandError> {
    let upper = role.trim().to_uppercase();
    if VALID_ROLES.contains(&upper.as_str()) {
        Ok(upper)
    } else {
        Err(validation_error("Role must be OFFICE or FIELD"))
    }
}

impl UpdateWorkerForm {
    /// Validates the form and builds the request body with only the provided fields.
    pub fn to_body(&self) -> Result<serde_json::Value, CommandError> {
        let mut body = serde_json::Map::new();

        if let Some(name) = &self.name {
            let n = name.trim();
            if n.chars().count() < 2 || n.chars().count() > 255 {
                return Err(validation_error(
                    "El nombre debe tener entre 2 y 255 caracteres",
                ));
            }
            body.insert("name".into(), n.into());
        }
        if let Some(run) = &self.run {
            body.insert("run".into(), validate_run(run)?.into());
        }
        if let Some(email) = &self.personal_email {
            validate_personal_email(email)?;
            body.insert("personal_email".into(), email.trim().into());
        }
        if let Some(role) = &self.role_type {
            body.insert("role_type".into(), validate_role(role)?.into());
        }
        if let Some(title) = &self.job_title {
            validate_job_title(title)?;
            body.insert("job_title".into(), title.trim().into());
        }
        if let Some(w) = &self.workplace_id {
            if w.trim().is_empty() {
                return Err(validation_error("workplace_id no puede estar vacío"));
            }
            body.insert("workplace_id".into(), w.trim().into());
        }
        if let Some(m) = self.work_mode {
            body.insert("work_mode".into(), m.as_str().into());
        }
        if let Some(exempt) = self.art22_exempt {
            body.insert("art22_exempt".into(), serde_json::Value::Bool(exempt));
        }
        if let Some(cause) = &self.location_cause {
            let c = cause.trim();
            if !c.is_empty() {
                validate_location_cause(Some(c))?;
            }
            body.insert("location_cause".into(), c.into());
        }
        if let Some(tz) = &self.timezone {
            validate_timezone(tz)?;
            body.insert("timezone".into(), tz.trim().into());
        }

        if body.is_empty() {
            return Err(validation_error("No fields to update"));
        }
        Ok(serde_json::Value::Object(body))
    }
}

pub fn ensure_matches_request(
    form: &CreateWorkerForm,
    created: &WorkerResponse,
) -> Result<(), CommandError> {
    if created.requested_consent_flags != form.consent_flags {
        return Err(CommandError::new(
            "ENROLLMENT_TAMPER_CHECK_FAILED",
            "Server returned different requested consent flags",
        ));
    }

    let normalized_expected = form.normalized_descriptions();
    if created.consent_descriptions != normalized_expected {
        return Err(CommandError::new(
            "ENROLLMENT_TAMPER_CHECK_FAILED",
            "Server returned different consent descriptions",
        ));
    }

    Ok(())
}

impl WorkerListQuery {
    /// Builds `/workers?…` with validated, percent-encoded parameters (RF-ADMIN-03-1).
    pub fn to_endpoint(&self) -> Result<String, CommandError> {
        let mut params = Vec::new();
        if let Some(p) = self.page {
            params.push(format!("page={}", p.max(1)));
        }
        if let Some(pp) = self.per_page {
            params.push(format!("per_page={}", pp.clamp(1, MAX_PER_PAGE)));
        }
        if let Some(s) = self.search.as_deref().map(str::trim) {
            // Fuzzy search only from 2 characters to avoid hammering the server.
            if s.chars().count() >= MIN_SEARCH_LEN {
                params.push(format!(
                    "search={}",
                    utf8_percent_encode(s, QUERY_VALUE_ENCODE_SET)
                ));
            }
        }
        if let Some(r) = &self.role_type {
            params.push(format!("role_type={}", validate_role(r)?));
        }
        if let Some(st) = &self.status {
            params.push(format!("status={}", WorkerStatus::parse(st)?.as_str()));
        }
        if let Some(active) = self.is_active {
            params.push(format!("is_active={}", active));
        }
        // Filtered by the API since TASK-33 (RF-ADMIN-24-1); validated here so nothing malformed
        // reaches the query string.
        if let Some(id) = self.workplace_id.as_deref().map(str::trim) {
            if !id.is_empty() {
                let id = uuid::Uuid::parse_str(id)
                    .map_err(|_| validation_error("Lugar de trabajo inválido"))?;
                params.push(format!("workplace_id={id}"));
            }
        }
        if let Some(m) = self.work_mode.as_deref().map(str::trim) {
            if !m.is_empty() {
                params.push(format!("work_mode={}", WorkMode::parse(m)?.as_str()));
            }
        }

        Ok(if params.is_empty() {
            "/workers".to_string()
        } else {
            format!("/workers?{}", params.join("&"))
        })
    }
}

pub(super) fn validate_worker_id(id: &str) -> Result<(), CommandError> {
    let valid = !id.is_empty()
        && id.len() <= 64
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if valid {
        Ok(())
    } else {
        Err(validation_error("Identificador de trabajador inválido"))
    }
}
