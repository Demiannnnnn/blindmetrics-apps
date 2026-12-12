//! Enrollment package v2 verification (SEC-07, RF-ADMIN-09-1) and enrollment code regeneration.

use super::*;

/// Enrollment code lifetime accepted by the API (hours).
pub(super) const MIN_TTL_HOURS: u32 = 1;

pub(super) const MAX_TTL_HOURS: u32 = 72;

pub(super) const DEFAULT_TTL_HOURS: u32 = 24;

pub(super) fn integrity_error(field: &str) -> CommandError {
    tracing::error!(field, "enrollment integrity check failed");
    CommandError::new(
        "ENROLLMENT_INTEGRITY_ERROR",
        "El paquete de vinculación del servidor no coincide con tu llave local. No se muestra el QR: revisa la conexión con el servidor.",
    )
}

/// SEC-10: `https://` (plus `http://` when `allow_http`, debug builds), a host, no
/// credentials and no fragment.
pub fn validate_qr_api_url(url: &str, allow_http: bool) -> Result<(), CommandError> {
    let rest = if let Some(rest) = url.strip_prefix("https://") {
        rest
    } else if let Some(rest) = url.strip_prefix("http://").filter(|_| allow_http) {
        rest
    } else {
        return Err(integrity_error("api_url"));
    };
    let authority = rest.split(['/', '?']).next().unwrap_or_default();
    if authority.is_empty()
        || authority.contains('@')
        || url.contains('#')
        || url.chars().any(char::is_whitespace)
    {
        return Err(integrity_error("api_url"));
    }
    Ok(())
}

pub(super) fn constant_time_eq(a: &str, b: &str) -> bool {
    a.len() == b.len() && bool::from(a.as_bytes().ct_eq(b.as_bytes()))
}

/// RF-ADMIN-09-1: recomputes the commitment with the **local** key and checks the server's
/// commitment, safety code and `qr_payload`. Any difference ⇒ no QR.
pub fn verify_enrollment_package(
    local_admin_pub_b64: &str,
    worker: &WorkerResponse,
    enrollment: &EnrollmentPackage,
    allow_http: bool,
) -> Result<EnrollmentView, CommandError> {
    let manifest = EnrollmentManifest::new(
        local_admin_pub_b64.to_owned(),
        worker.consent_version,
        worker.requested_consent_flags,
        worker.consent_descriptions.clone(),
    )
    .map_err(|_| integrity_error("manifest"))?;
    let local_commitment =
        manifest_commitment(&manifest).map_err(|_| integrity_error("manifest"))?;
    if !constant_time_eq(
        &local_commitment,
        &enrollment.commitment.to_ascii_lowercase(),
    ) {
        return Err(integrity_error("commitment"));
    }
    let local_safety_code =
        safety_code(&local_commitment).map_err(|_| integrity_error("safety_code"))?;
    if local_safety_code != enrollment.safety_code {
        return Err(integrity_error("safety_code"));
    }
    let qr = EnrollmentQr::parse_payload(&enrollment.qr_payload)
        .map_err(|_| integrity_error("qr_payload"))?;
    if qr.code != format_qr_code(&enrollment.code)
        || !constant_time_eq(&qr.commitment.to_ascii_lowercase(), &local_commitment)
    {
        return Err(integrity_error("qr_payload"));
    }
    validate_qr_api_url(&qr.api_url, allow_http)?;
    Ok(EnrollmentView {
        qr_payload: enrollment.qr_payload.clone(),
        code: enrollment.code.clone(),
        safety_code: local_safety_code,
        commitment: local_commitment,
        expires_at: enrollment.expires_at.clone(),
        api_url: qr.api_url,
    })
}

pub(super) fn validate_ttl(ttl_hours: Option<u32>) -> Result<u32, CommandError> {
    let ttl = ttl_hours.unwrap_or(DEFAULT_TTL_HOURS);
    if !(MIN_TTL_HOURS..=MAX_TTL_HOURS).contains(&ttl) {
        return Err(validation_error(
            "La vigencia del código debe estar entre 1 y 72 horas",
        ));
    }
    Ok(ttl)
}

/// RF-ADMIN-09-3: new code, then verification against the worker's current manifest.
/// `409 ENROLLMENT_ALREADY_COMPLETED` (`details.hint = REVOKE_FIRST`) reaches the UI as is.
pub async fn workers_regenerate_token_with_client(
    client: &AdminApiClient,
    id: &str,
    ttl_hours: Option<u32>,
) -> Result<EnrollmentView, CommandError> {
    validate_worker_id(id)?;
    let ttl = validate_ttl(ttl_hours)?;
    let admin_pub = get_admin_public_key()?;
    let resp: RegenerateTokenResponse = client
        .post_json(
            &format!("/workers/{id}/enrollment-token"),
            &serde_json::json!({ "enrollment_ttl_hours": ttl }),
        )
        .await?;
    let worker = workers_get_with_client(client, id).await?;
    let view = verify_enrollment_package(
        &admin_pub,
        &worker,
        &resp.enrollment,
        cfg!(debug_assertions),
    )?;
    tracing::info!(worker_id = %id, "enrollment code regenerated");
    Ok(view)
}

#[tauri::command]
pub async fn workers_regenerate_token(
    id: String,
    ttl_hours: Option<u32>,
) -> Result<EnrollmentView, CommandError> {
    workers_regenerate_token_with_client(get_api_client(), &id, ttl_hours).await
}

/// `XXXX-XXXX-XXXX` form of a 12-symbol code (the API may return it with or without hyphens).
pub(super) fn format_qr_code(raw: &str) -> String {
    let clean: String = raw.chars().filter(|c| *c != '-' && *c != ' ').collect();
    if clean.len() == 12 {
        format!("{}-{}-{}", &clean[0..4], &clean[4..8], &clean[8..12])
    } else {
        raw.to_string()
    }
}
